import { Pool } from "pg";
import { afterAll, describe, expect, inject, it } from "vitest";

import { resolveTestDatabaseUrl } from "../integration/test-database";
import { sessionCookieFrom, submitForm } from "./forms";
import { get } from "./http";

const A = "a.barbearia.test";
const B = "b.barbearia.test";
const passwords = inject("passwords");
const pool = new Pool({ connectionString: resolveTestDatabaseUrl(), max: 1 });

afterAll(async () => {
  // Leave A as the other test files expect it (fresh 25 min report).
  await pool.query("UPDATE queue_status SET wait_minutes = 25, paused = false, updated_at = now() WHERE shop_id = (SELECT id FROM shops WHERE slug = 'a')");
  await pool.end();
  // Written behind the app's back, so the server's public queue cache (PUBLIC_QUEUE_CACHE_MS,
  // 2 s by default, audit plan C1.1) may still hold the last panel value: let it expire.
  await new Promise((resolve) => setTimeout(resolve, 2_100));
});

async function cookieFor(host: string, usuario: string, senha: string): Promise<string> {
  const res = await submitForm({ host, page: "/entrar", fields: { usuario, senha } });
  const cookie = sessionCookieFrom(res);
  if (!cookie) throw new Error("login failed");
  return cookie;
}

/** Posts the queue form of the panel the way a browser without JavaScript does. */
async function postQueue(host: string, cookie: string, fields: Record<string, string>, origin?: string | null) {
  const page = await get("/painel", { host, cookie });
  const forms = page.body.match(/<form[\s\S]*?<\/form>/g) ?? [];
  const formIndex = forms.findIndex((form) => form.includes('name="revisao"'));
  if (formIndex < 0) throw new Error(`queue form not found (status ${page.status})`);
  return submitForm({ host, page: "/painel", cookie, formIndex, fields, origin });
}

const status = async (slug: string) =>
  (await pool.query("SELECT wait_minutes, paused, updated_at, revision FROM queue_status WHERE shop_id = (SELECT id FROM shops WHERE slug = $1)", [slug])).rows[0];
const revisionOf = async (slug: string) => String((await status(slug))?.revision ?? 0);
const publicView = async (host: string) => (JSON.parse((await get("/api/fila", { host })).body) as { view: Record<string, unknown> }).view;

describe("queue panel → public thermometer over HTTP (production build)", () => {
  it("a barber of A updates A; the public endpoint of A follows and B does not change", async () => {
    const cookie = await cookieFor(A, "barbeiro", passwords.barberA);
    const beforeB = await status("b");
    const before = Date.now();
    await postQueue(A, cookie, { acao: "salvar", espera: "33", revisao: await revisionOf("a") });

    expect(await publicView(A)).toMatchObject({ state: "normal", waitMinutes: 33 });
    expect(await status("b")).toEqual(beforeB);
    const saved = await status("a");
    expect(new Date(saved.updated_at).getTime()).toBeGreaterThanOrEqual(before - 1000); // server clock
    const audit = await pool.query(
      "SELECT a.reason, u.username FROM audit_events a JOIN users u ON u.id = a.actor_user_id WHERE a.action = 'queue.updated' ORDER BY a.created_at DESC LIMIT 1",
    );
    expect(audit.rows[0]).toEqual({ reason: "espera 33 min", username: "barbeiro" });
  });

  it("forged authority fields do not change the shop, the time or the actor", async () => {
    const cookie = await cookieFor(A, "barbeiro", passwords.barberA);
    const idB = (await pool.query("SELECT id FROM shops WHERE slug = 'b'")).rows[0].id as string;
    const beforeB = await status("b");
    await postQueue(A, cookie, {
      acao: "salvar",
      espera: "70",
      revisao: await revisionOf("a"),
      shopId: idB,
      updatedAt: "2099-01-01T00:00:00.000Z",
      papel: "owner",
      usuario: "dono",
    });
    expect(await publicView(A)).toMatchObject({ state: "full", waitMinutes: 70 });
    expect(new Date((await status("a")).updated_at).getUTCFullYear()).toBeLessThan(2099);
    expect(await status("b")).toEqual(beforeB);
  });

  it("a form with an old revision (another tab) changes nothing", async () => {
    const cookie = await cookieFor(A, "dono", passwords.ownerA);
    const old = await revisionOf("a");
    await postQueue(A, cookie, { acao: "salvar", espera: "12", revisao: old });
    const after = await status("a");
    await postQueue(A, cookie, { acao: "pausar", revisao: old }); // stale form
    expect(await status("a")).toEqual(after);
  });

  // Another origin is aborted by Next.js itself (built-in Server Action CSRF check, status 500 on
  // 16.4.6, before our code); a missing Origin passes Next.js and is refused by our own check.
  it.each([
    ["no session", null, A, undefined],
    ["another origin", "owner", A, "https://evil.example"],
    ["no Origin header", "owner", A, null],
    ["A's session on B", "owner", B, undefined],
  ] as const)("%s: nothing is written", async (_label, who, host, origin) => {
    const cookie = who ? await cookieFor(A, "dono", passwords.ownerA) : "";
    const beforeA = await status("a");
    const beforeB = await status("b");
    const target = host === B ? B : A;
    const res = await (async () => {
      try {
        return await postQueue(target, cookie, { acao: "salvar", espera: "1", revisao: await revisionOf(host === B ? "b" : "a") }, origin);
      } catch (error) {
        return { status: 0, error };
      }
    })();
    expect("body" in res ? res.body : "").not.toContain("Salvo às");
    expect(await status("a")).toEqual(beforeA);
    expect(await status("b")).toEqual(beforeB);
  });
});

describe("GET /api/painel/fila — private panel data", () => {
  it("requires a session of this shop and is never cached", async () => {
    expect((await get("/api/painel/fila", { host: A })).status).toBe(401);
    const cookie = await cookieFor(A, "barbeiro", passwords.barberA);
    expect((await get("/api/painel/fila", { host: B, cookie })).status).toBe(403);
    const res = await get("/api/painel/fila", { host: A, cookie });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(JSON.parse(res.body)).toMatchObject({ configured: true, revision: expect.any(Number), reminderDue: expect.any(Boolean) });
  });

  it("does not record session activity (polling cannot keep a session alive)", async () => {
    const cookie = await cookieFor(A, "barbeiro", passwords.barberA);
    const token = cookie.split("=")[1] ?? "";
    const seen = async () =>
      (await pool.query("SELECT last_seen_at FROM sessions WHERE id = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [token])).rows[0]?.last_seen_at;
    await pool.query("UPDATE sessions SET last_seen_at = now() - interval '10 minutes' WHERE id = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [token]);
    const before = await seen();
    for (let i = 0; i < 3; i++) await get("/api/painel/fila", { host: A, cookie });
    expect(await seen()).toEqual(before);
  });

  it("the public endpoint still carries no private fields", async () => {
    const body = (await get("/api/fila", { host: A })).body;
    for (const key of ["revision", "reminder", "saved", "barbeiro", "dono", "username"]) expect(body).not.toContain(key);
  });
});
