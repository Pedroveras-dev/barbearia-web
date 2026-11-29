import { describe, expect, it } from "vitest";

import { buildDemoShopUrl } from "@/features/platform/demo-url";

const base = { rootDomain: "barbearia.test", appEnv: "local" as const, slug: "barbearia-a" };

describe("buildDemoShopUrl — link from the platform page to a fictitious shop", () => {
  it("uses the platform's own Host (scheme http locally) and keeps its port", () => {
    expect(buildDemoShopUrl({ ...base, rawHost: "barbearia.test:3000" })).toBe("http://barbearia-a.barbearia.test:3000/");
    expect(buildDemoShopUrl({ ...base, rawHost: "barbearia.test:3000", path: "/cortes" })).toBe("http://barbearia-a.barbearia.test:3000/cortes");
  });

  it("uses https outside local and omits the port when the Host has none", () => {
    expect(buildDemoShopUrl({ ...base, appEnv: "staging", rawHost: "barbearia.test" })).toBe("https://barbearia-a.barbearia.test/");
  });

  it("accepts www.<root> and mixed case, always linking under the root domain", () => {
    expect(buildDemoShopUrl({ ...base, rawHost: "WWW.Barbearia.Test:3100" })).toBe("http://barbearia-a.barbearia.test:3100/");
  });

  it("works with localhost as the root domain", () => {
    expect(buildDemoShopUrl({ ...base, rootDomain: "localhost", rawHost: "localhost:3000", slug: "a" })).toBe("http://a.localhost:3000/");
  });

  it.each([
    ["missing Host", null],
    ["empty Host", ""],
    ["a shop host, not the platform", "barbearia-b.barbearia.test:3000"],
    ["a misleading suffix", "barbearia.test.evil.tld"],
    ["another domain", "evil.tld:3000"],
    ["an invalid port", "barbearia.test:99999"],
    ["userinfo", "x@barbearia.test"],
    ["an IPv6 literal", "[::1]:3000"],
  ])("returns null for %s", (_case, rawHost) => {
    expect(buildDemoShopUrl({ ...base, rawHost })).toBeNull();
  });

  it.each(["www", "admin", "painel", "A_B", "-a", "a.b", ""])("returns null for the slug %j (reserved or malformed)", (slug) => {
    expect(buildDemoShopUrl({ ...base, slug, rawHost: "barbearia.test:3000" })).toBeNull();
  });

  it("never builds a link in production", () => {
    expect(buildDemoShopUrl({ ...base, appEnv: "production", rawHost: "barbearia.test" })).toBeNull();
  });
});
