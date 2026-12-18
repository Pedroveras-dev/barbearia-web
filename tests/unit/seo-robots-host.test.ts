import { describe, expect, it } from "vitest";

import { trustedAuthority } from "@/server/seo/authority";
import { isPrivatePath, robotsTagFor, robotsTxt } from "@/server/seo/robots";
import { isPlatformPath } from "@/server/tenant/platform-paths";

const ROOT = "barbearia.test";

describe("robotsTxt", () => {
  it("blocks everything when the site is not indexable", () => {
    expect(robotsTxt(false)).toBe("User-agent: *\nDisallow: /\n");
  });

  it("allows public pages and disallows the private areas when indexable (no sitemap yet)", () => {
    const body = robotsTxt(true);
    expect(body).toBe(
      "User-agent: *\nAllow: /\nDisallow: /painel\nDisallow: /entrar\nDisallow: /acesso\nDisallow: /minhas-reservas\nDisallow: /cliente\nDisallow: /definir-senha\nDisallow: /sair\nDisallow: /api/\n",
    );
    expect(body).not.toMatch(/sitemap/i);
  });
});

describe("X-Robots-Tag decision", () => {
  it.each(["/painel", "/painel/", "/painel/cortes/novo", "/entrar", "/definir-senha", "/sair", "/api/fila", "/api/painel/fila", "/API/fila", "/Painel"])(
    "%s is private",
    (path) => {
      expect(isPrivatePath(path)).toBe(true);
      expect(robotsTagFor(path, true)).toBe("noindex, nofollow");
      expect(robotsTagFor(path, false)).toBe("noindex, nofollow");
    },
  );

  it.each(["/", "/cortes", "/cortes/degrade", "/painelx", "/entrar-agora", "/apix", "/midia/x.webp", "/robots.txt"])("%s is public", (path) => {
    expect(isPrivatePath(path)).toBe(false);
    expect(robotsTagFor(path, true)).toBeNull();
    expect(robotsTagFor(path, false)).toBe("noindex, nofollow");
  });
});

describe("trustedAuthority: only the Host header, validated", () => {
  it.each([
    ["a.barbearia.test", { shop: "a.barbearia.test" }, "a.barbearia.test"],
    ["a.barbearia.test:3199", { shop: "a.barbearia.test" }, "a.barbearia.test:3199"],
    ["A.BARBEARIA.TEST:3199", { shop: "a.barbearia.test" }, "a.barbearia.test:3199"],
    ["A.BARBEARIA.TEST", { shop: "A.Barbearia.Test" }, "a.barbearia.test"],
    ["barbearia.test:3199", "platform", "barbearia.test:3199"],
    ["www.barbearia.test", "platform", "barbearia.test"], // one canonical for the platform
  ] as const)("%s (%j) → %s", (raw, expect_, expected) => {
    expect(trustedAuthority(raw, ROOT, expect_)).toBe(expected);
  });

  it.each([
    [null, "platform"],
    ["", "platform"],
    ["a.barbearia.test", "platform"], // a shop host is not the platform
    ["barbearia.test", { shop: "barbearia.test" }], // the platform is not a shop
    ["b.barbearia.test", { shop: "a.barbearia.test" }], // host differs from the route segment
    ["evil.tld", "platform"],
    ["a.barbearia.test.evil.tld", { shop: "a.barbearia.test.evil.tld" }],
    ["a.barbearia.test:0", { shop: "a.barbearia.test" }],
    ["user@barbearia.test", "platform"],
    ["barbearia.test, evil.tld", "platform"],
    ["api.barbearia.test", { shop: "api.barbearia.test" }], // reserved slug
  ] as const)("%j (%j) → null", (raw, expectation) => {
    expect(trustedAuthority(raw, ROOT, expectation)).toBeNull();
  });
});

describe("isPlatformPath (P-T07)", () => {
  it.each(["/", "/robots.txt", "/favicon.ico", "/_next/static/chunks/x.js", "/_next/data/x.json", "/__nextjs_original-stack-frames"])("%s is served", (path) => {
    expect(isPlatformPath(path)).toBe(true);
  });

  it.each(["/nao-existe", "/cortes", "/painel", "/entrar", "/api/fila", "/robots.txt/", "/_next", "/index.html", "/sitemap.xml"])("%s is a 404", (path) => {
    expect(isPlatformPath(path)).toBe(false);
  });
});
