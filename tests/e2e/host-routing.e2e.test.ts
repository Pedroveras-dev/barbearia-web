import { describe, expect, it } from "vitest";

import { get } from "./http";

const A = "Barbearia A (fictícia)";
const B = "Barbearia B (fictícia)";

describe("host routing over HTTP (next start + real PostgreSQL)", () => {
  it("alternating A/B hosts each render only their own shop", async () => {
    for (const [host, own, other] of [
      ["a.barbearia.test", A, B],
      ["b.barbearia.test", B, A],
      ["a.barbearia.test:3199", A, B],
      ["B.BARBEARIA.TEST", B, A],
    ] as const) {
      const res = await get("/", { host });
      expect(res.status, host).toBe(200);
      expect(res.body).toContain(own);
      expect(res.body).not.toContain(other);
      // Shop pages must never be stored by a shared cache. (Next 16.4.6 drops
      // `Vary: Host` on App Router responses — see DECISOES.md, pending P-T01.)
      expect(res.headers["cache-control"]).toMatch(/private/);
      expect(res.headers["cache-control"]).toMatch(/no-store/);
    }
  });

  it("platform host renders the platform page, not a shop", async () => {
    for (const host of ["barbearia.test", "www.barbearia.test"]) {
      const res = await get("/", { host });
      expect(res.status, host).toBe(200);
      expect(res.body).toContain("O que a primeira fase entrega");
      // Demo links to A exist outside production (T11), but never A's own page.
      expect(res.body).not.toContain('id="nome-barbearia"');
    }
  });

  it("forged X-Forwarded-Host and tenant headers do not change the shop", async () => {
    const res = await get("/", {
      host: "a.barbearia.test",
      "x-forwarded-host": "b.barbearia.test",
      "x-forwarded-proto": "https",
      "x-shop-id": "00000000-0000-4000-8000-000000000000",
      "x-tenant": "b",
    });
    expect(res.status).toBe(200);
    expect(res.body).toContain(A);
    expect(res.body).not.toContain(B);
  });

  it("forwarded host cannot turn the platform or an unknown host into a shop", async () => {
    // The platform page links the demo shops by name (T11), but never renders a shop's own page.
    const platform = await get("/", { host: "barbearia.test", "x-forwarded-host": "b.barbearia.test" });
    expect(platform.body).toContain("O que a primeira fase entrega");
    expect(platform.body).not.toContain('id="nome-barbearia"');
    expect((await get("/", { host: "evil.tld", "x-forwarded-host": "a.barbearia.test" })).status).toBe(404);
  });

  it.each([
    "a.barbearia.test.evil.tld",
    "evilbarbearia.test",
    "x.a.barbearia.test",
    "c.barbearia.test", // well-formed, not registered → real 404 before streaming
    "api.barbearia.test",
    "a.barbearia.test.",
    "127.0.0.1:3199",
  ])("unknown or invalid host %s → 404 with no shop data", async (host) => {
    const res = await get("/", { host });
    expect(res.status).toBe(404);
    expect(res.body).not.toContain(A);
    expect(res.body).not.toContain(B);
    expect(res.headers.vary).toMatch(/host/i);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it.each([
    ["barbearia.test", "/a.barbearia.test"],
    ["barbearia.test", "/A.BARBEARIA.TEST"],
    ["barbearia.test", "/a%2Ebarbearia%2Etest"],
    ["a.barbearia.test", "/b.barbearia.test"],
    ["a.barbearia.test", "/a.barbearia.test"],
    ["b.barbearia.test", "/a.barbearia.test/cortes"],
  ])("internal rewrite segment is unreachable: host %s path %s → 404", async (host, path) => {
    const res = await get(path, { host });
    expect(res.status).toBe(404);
    expect(res.body).not.toContain(A);
    expect(res.body).not.toContain(B);
  });

  it("trailing-slash variant of the internal segment redirects on the same host, then 404", async () => {
    const first = await get("/b.barbearia.test/", { host: "barbearia.test" });
    expect(first.status).toBe(308);
    expect(first.body).not.toContain(B);
    const location = new URL(String(first.headers.location), "http://placeholder");
    expect(location.pathname).toBe("/b.barbearia.test");
    const second = await get(location.pathname, { host: "barbearia.test" });
    expect(second.status).toBe(404);
    expect(second.body).not.toContain(B);
  });

  it("an unknown path on a valid shop is a 404 without the other shop's data", async () => {
    const res = await get("/nao-existe", { host: "a.barbearia.test" });
    expect(res.status).toBe(404);
    expect(res.body).toContain("Página não encontrada");
    expect(res.body).not.toContain(B);
  });
});
