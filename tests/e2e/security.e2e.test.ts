import { describe, expect, it } from "vitest";

import { get, send } from "./http";

// Audit of 04/12: achado 2 (security headers, plan C1.5), achado 3 (per-IP limit, plan C1.2)
// and P-T05/P-T07 leftovers (plan C1.9), against the production build.
const A = "a.barbearia.test";
const PLATFORM = "barbearia.test";
const header = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(", ") : (value ?? ""));

describe("security headers on pages, APIs and rejections", () => {
  it.each([
    [PLATFORM, "/", 200],
    [A, "/", 200],
    [A, "/cortes", 200],
    [A, "/entrar", 200],
    [A, "/painel", 303],
    [A, "/api/fila", 200],
    [A, "/cortes/nao-existe", 404],
    ["nao-existe.barbearia.test", "/", 404],
  ])("%s%s answers %i with the security headers", async (host, path, status) => {
    const res = await get(path, { host });
    expect(res.status).toBe(status);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(header(res.headers["permissions-policy"])).toContain("camera=()");
    const csp = header(res.headers["content-security-policy-report-only"]);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("the login and the panel send no Referer to other sites; public pages send only the origin", async () => {
    expect((await get("/entrar", { host: A })).headers["referrer-policy"]).toBe("no-referrer");
    expect((await get("/painel", { host: A })).headers["referrer-policy"]).toBe("no-referrer");
    expect((await get("/", { host: A })).headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("static build files are served with nosniff too", async () => {
    const page = await get("/", { host: A });
    const asset = /\/_next\/static\/[^"']+\.js/.exec(page.body)?.[0];
    expect(asset).toBeDefined();
    const res = await get(asset ?? "/", { host: A });
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("pages and the queue API are never stored by a shared cache (P-T01: Vary: Host is not reliable)", async () => {
    for (const [host, path] of [[A, "/"], [A, "/cortes"], [A, "/api/fila"], [PLATFORM, "/"]] as const) {
      const cacheControl = header((await get(path, { host })).headers["cache-control"]);
      expect(cacheControl, `${host}${path}`).toMatch(/private|no-store/);
    }
  });
});

describe("per-IP limit behind a trusted proxy (plan C1.2)", () => {
  it("after 120 requests in a minute one client gets 429 with Retry-After; others are not affected", async () => {
    const client = { host: A, "x-test-client-ip": "203.0.113.10" };
    const statuses: number[] = [];
    for (let i = 0; i < 120; i += 1) statuses.push((await get("/api/fila", client)).status);
    expect(statuses.every((status) => status === 200)).toBe(true);

    const limited = await get("/api/fila", client);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    expect(JSON.parse(limited.body)).toEqual({ error: { code: "rate_limited", message: expect.any(String) } });

    // Same client on a page: plain text 429. Another client and another shop are free.
    expect((await get("/", client)).status).toBe(429);
    expect((await get("/api/fila", { host: A, "x-test-client-ip": "203.0.113.11" })).status).toBe(200);
    expect((await get("/api/fila", { host: "b.barbearia.test", "x-test-client-ip": "203.0.113.10" })).status).toBe(200);
  });

  it("an invalid IP in the trusted header is ignored, never used as a key", async () => {
    const res = await get("/api/fila", { host: A, "x-test-client-ip": "<script>" });
    expect(res.status).toBe(200);
  });
});

describe("body size of writes without a session (security review of 09/12)", () => {
  const big = Buffer.alloc(200 * 1024, "a");
  const form = { "content-type": "application/x-www-form-urlencoded", origin: `http://${A}` };

  it("the login, set-password and a signed-out panel refuse a 200 KB body with 413", async () => {
    for (const path of ["/entrar", "/definir-senha", "/painel", "/painel/cortes"]) {
      const res = await send("POST", path, { host: A, ...form, "content-length": String(big.length) }, big);
      expect(res.status, path).toBe(413);
    }
  });

  it("a normal small login form still reaches the action", async () => {
    const small = Buffer.from("usuario=dono&senha=errada");
    const res = await send("POST", "/entrar", { host: A, ...form, "content-length": String(small.length) }, small);
    expect(res.status).not.toBe(413);
  });
});
