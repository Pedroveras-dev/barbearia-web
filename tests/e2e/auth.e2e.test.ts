import { describe, expect, inject, it } from "vitest";

import { sessionCookieFrom, setCookieHeader, submitForm } from "./forms";
import { get, send } from "./http";

const A = "a.barbearia.test";
const B = "b.barbearia.test";
const passwords = inject("passwords");

async function signIn(host: string, usuario: string, senha: string) {
  const res = await submitForm({ host, page: "/entrar", fields: { usuario, senha } });
  return { res, cookie: sessionCookieFrom(res) };
}

describe("login, session and logout over HTTP (next start, production cookies)", () => {
  it("logs in with a host-only __Host- cookie: HttpOnly, Secure, SameSite=Lax, 8 h, no Domain", async () => {
    const { res, cookie } = await signIn(A, "dono", passwords.ownerA);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/painel");
    const header = setCookieHeader(res);
    expect(header).toMatch(/^__Host-bw_session=[A-Za-z0-9_-]{43};/);
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/Secure/i);
    expect(header).toMatch(/SameSite=lax/i);
    expect(header).toMatch(/Path=\//);
    expect(header).toMatch(/Max-Age=28800/);
    expect(header).not.toMatch(/Domain=/i);

    const panel = await get("/painel", { host: A, cookie: cookie ?? "" });
    expect(panel.status).toBe(200);
    expect(panel.body).toContain("Conectado como");
    expect(panel.body).toContain("Barbearia A (fictícia)");
    expect(panel.headers["cache-control"]).toMatch(/private|no-store/);
  });

  it("answers wrong password and unknown user with the same message and no cookie", async () => {
    for (const [usuario, senha] of [
      ["dono", "senha errada porém longa"],
      ["ninguem", "senha errada porém longa"],
    ]) {
      const { res, cookie } = await signIn(A, usuario, senha);
      expect(res.status).toBe(200);
      expect(res.body).toContain("Usuário ou senha incorretos.");
      expect(cookie).toBeUndefined();
    }
  });

  it("'Entrar' in the home header opens 'cliente ou barbeiro?'; someone signed in goes from /entrar straight to the panel", async () => {
    const home = await get("/", { host: A });
    expect(home.body).toMatch(/<header[\s\S]*href="\/acesso"[\s\S]*<\/header>/);
    const choice = await get("/acesso", { host: A });
    expect(choice.status).toBe(200);
    expect(choice.body).toContain("Sou cliente");
    expect(choice.body).toContain("Sou barbeiro");
    expect(choice.body).toContain('href="/cliente/entrar"');
    expect(choice.body).toContain('href="/entrar"');
    const { cookie } = await signIn(A, "dono", passwords.ownerA);
    const again = await get("/entrar", { host: A, cookie: cookie ?? "" });
    // Streamed page: a real redirect status, or Next's in-page redirect to the same path.
    const target = again.status >= 300 && again.status < 400 ? again.headers.location : /NEXT_REDIRECT;[^;]*;\/painel;/.test(again.body) ? "/painel" : null;
    expect(target).toBe("/painel");
    // Without a session, or with A's session on B, the form is shown.
    expect((await get("/entrar", { host: A })).body).toContain("Usuário");
    expect((await get("/entrar", { host: B, cookie: cookie ?? "" })).body).toContain("Usuário");
  });

  it("sends visitors without a session to the login page with a real 303", async () => {
    const res = await get("/painel", { host: A });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/entrar");
    const forged = await get("/painel", { host: A, cookie: "__Host-bw_session=" + "A".repeat(43) });
    expect(forged.status).toBe(303);
    // A forged X-Forwarded-Proto/Host must not turn the redirect into another origin.
    const proto = await get("/painel", { host: A, "x-forwarded-proto": "https", "x-forwarded-host": "evil.example" });
    expect([proto.status, proto.headers.location]).toEqual([303, "/entrar"]);
  });

  it("answers 403 to a session of shop A presented on shop B, without B's data", async () => {
    const { cookie } = await signIn(A, "dono", passwords.ownerA);
    const res = await get("/painel", { host: B, cookie: cookie ?? "" });
    expect(res.status).toBe(403);
    expect(res.body).not.toContain("Barbearia B");
    expect(res.body).not.toContain("Conectado como");
  });

  it("ignores a forged tenant header or shop id next to the cookie", async () => {
    const { cookie } = await signIn(A, "dono", passwords.ownerA);
    const res = await get("/painel", { host: B, cookie: cookie ?? "", "x-forwarded-host": A, "x-shop-id": "a", "x-tenant": "a" });
    expect(res.status).toBe(403);
  });

  it("logout revokes the session on the server: the old cookie no longer opens the panel", async () => {
    const { cookie } = await signIn(A, "dono", passwords.ownerA);
    const out = await send("POST", "/sair", { host: A, origin: `http://${A}`, cookie: cookie ?? "" });
    expect(out.status).toBe(303);
    expect(out.headers.location).toBe("/entrar?motivo=saiu");
    expect(setCookieHeader(out)).toMatch(/__Host-bw_session=;.*Max-Age=0/i);
    const reused = await get("/painel", { host: A, cookie: cookie ?? "" });
    expect(reused.status).toBe(303);
    expect(reused.headers.location).toBe("/entrar?motivo=sessao-expirada");
  });

  it("a barber sees no staff management", async () => {
    const { cookie } = await signIn(A, "barbeiro", passwords.barberA);
    const panel = await get("/painel", { host: A, cookie: cookie ?? "" });
    expect(panel.body).toContain("Barbeiro");
    expect(panel.body).not.toContain("Adicionar barbeiro");
  });
});

describe("mutations refuse other origins", () => {
  it.each([
    ["another site", "https://evil.example"],
    ["the other shop", `http://${B}`],
    ["a misleading suffix", `http://${A}.evil.tld`],
    ["no Origin header", null],
  ])("login posted from %s sets no cookie", async (_label, origin) => {
    const res = await submitForm({ host: A, page: "/entrar", fields: { usuario: "dono", senha: passwords.ownerA }, origin });
    expect(sessionCookieFrom(res)).toBeUndefined();
    expect(res.headers.location).not.toBe("/painel");
  });

  it("logout posted from another origin keeps the session", async () => {
    const { cookie } = await signIn(A, "dono", passwords.ownerA);
    for (const origin of ["https://evil.example", `http://${B}`]) {
      const res = await send("POST", "/sair", { host: A, origin, cookie: cookie ?? "" });
      expect(res.status).toBe(403);
      expect(JSON.parse(res.body)).toEqual({ error: { code: "forbidden_origin", message: "Requisição não permitida." } });
    }
    expect((await send("POST", "/sair", { host: A, cookie: cookie ?? "" })).status).toBe(403);
    expect((await get("/painel", { host: A, cookie: cookie ?? "" })).status).toBe(200);
  });
});
