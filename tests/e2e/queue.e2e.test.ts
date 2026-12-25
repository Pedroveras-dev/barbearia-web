import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

import { resolveTestDatabaseUrl } from "../integration/test-database";
import { get } from "./http";

const A = "a.barbearia.test";
const B = "b.barbearia.test";
const BROKEN = "quebrada.barbearia.test";
const pool = new Pool({ connectionString: resolveTestDatabaseUrl(), max: 1 });

afterAll(async () => {
  await pool.end();
});

const json = (body: string) => JSON.parse(body) as Record<string, unknown>;
const shopId = async (slug: string) => (await pool.query<{ id: string }>("SELECT id FROM shops WHERE slug = $1", [slug])).rows[0]?.id ?? "";

describe("public queue thermometer over HTTP (production build)", () => {
  it("GET /api/fila: each host gets only its own queue, alternating A/B/A", async () => {
    for (const [host, state] of [[A, "normal"], [B, "stale"], [A, "normal"]] as const) {
      const res = await get("/api/fila", { host });
      expect(res.status).toBe(200);
      expect(json(res.body)).toMatchObject({ status: "ok", view: { state } });
    }
    expect(json((await get("/api/fila", { host: A })).body)).toMatchObject({ view: { waitMinutes: 25 } });
  });

  it("a stale report (121 min) carries no minutes", async () => {
    const view = json((await get("/api/fila", { host: B })).body).view as Record<string, unknown>;
    expect(view).toMatchObject({ state: "stale", reason: "expired" });
    expect(view).not.toHaveProperty("waitMinutes");
  });

  it("a shopId sent by the browser (query string or header) is ignored", async () => {
    const idB = await shopId("b");
    for (const path of [`/api/fila?shopId=${idB}`, `/api/fila?shop=b`]) {
      expect(json((await get(path, { host: A, "x-shop-id": idB, "x-tenant": "b" })).body)).toMatchObject({ view: { state: "normal", waitMinutes: 25 } });
    }
  });

  it("only public fields leave the server; no ids, users or sessions", async () => {
    const res = await get("/api/fila", { host: A });
    const body = json(res.body);
    expect(Object.keys(body).sort()).toEqual(["serverNow", "status", "view"]);
    expect(Object.keys(body.view as object).every((k) => ["state", "reason", "waitMinutes", "updatedAt", "changesAt"].includes(k))).toBe(true);
    for (const secret of [await shopId("a"), "dono", "barbeiro", "password", "session", "shop_id", "shopId"]) expect(res.body).not.toContain(secret);
  });

  it("is never cached and reading it twice does not renew the shop's report", async () => {
    const before = (await pool.query("SELECT updated_at FROM queue_status ORDER BY shop_id")).rows;
    const first = await get("/api/fila", { host: A });
    const second = await get("/api/fila", { host: A });
    expect(first.headers["cache-control"]).toBe("private, no-store");
    const updatedAt = (res: typeof first) => (json(res.body).view as Record<string, unknown>).updatedAt;
    expect(updatedAt(second)).toBe(updatedAt(first));
    expect((await pool.query("SELECT updated_at FROM queue_status ORDER BY shop_id")).rows).toEqual(before);
  });

  it("shop without queue settings: API says unconfigured and the home shows no thermometer", async () => {
    expect(json((await get("/api/fila", { host: BROKEN })).body)).toEqual({ status: "unconfigured" });
    const home = await get("/", { host: BROKEN });
    expect(home.body).not.toContain("Fila agora");
    expect(home.body).toContain("situação da fila ainda estão em preparação");
  });

  it("the home sign renders the state as text, with minutes only when allowed", async () => {
    const a = await get("/", { host: A });
    expect(a.body).toContain("Fila e horários agora");
    expect(a.body).toContain(">Aberto<");
    expect(a.body).toMatch(/>25<\/span>/);
    expect(a.body).toContain("min de espera");
    const b = await get("/", { host: B });
    expect(b.body).toContain("Sem informação recente");
    expect(b.body).not.toContain("min de espera");
    expect(b.body).not.toContain("Fila cheia");
  });

  it("the internal route cannot be used to read another shop's queue", async () => {
    expect((await get(`/${B}/api/fila`, { host: A })).status).toBe(404);
    expect((await get("/api/fila", { host: "c.barbearia.test" })).status).toBe(404);
  });
});
