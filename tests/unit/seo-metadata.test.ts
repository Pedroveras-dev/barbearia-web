import { describe, expect, it } from "vitest";

import { parseSiteEnv, type SiteEnv } from "@/lib/site-env";
import type { MetadataInput, PageKind } from "@/server/seo/contract";
import { buildMetadata, rootMetadata } from "@/server/seo/metadata";

const local = parseSiteEnv({});
const staging = parseSiteEnv({ APP_ENV: "staging", SITE_INDEXING: "allow" });
const productionDeny = parseSiteEnv({ APP_ENV: "production" });
const production = parseSiteEnv({ APP_ENV: "production", SITE_INDEXING: "allow" });

const home: PageKind = { kind: "shop-home", shopName: "Barbearia A", tagline: "Corte e barba no centro", neighborhood: "Centro", demo: false };
const input = (page: PageKind, host = "a.barbearia.test", path = "/"): MetadataInput => ({ page, host, path });
const canonicalOf = (env: SiteEnv, value: MetadataInput) => buildMetadata(value, env).alternates?.canonical;

describe("buildMetadata: titles and descriptions per page kind", () => {
  it("platform home uses the configured platform name and a neutral sentence", () => {
    const env = parseSiteEnv({ PLATFORM_NAME: "Navalha Sites" });
    const meta = buildMetadata(input({ kind: "platform-home" }, "barbearia.test"), env);
    expect(meta.title).toBe("Navalha Sites");
    expect(meta.description).toMatch(/barbearias/);
    expect(String(meta.description)).not.toMatch(/R\$|grátis|melhor|agend|pix|whatsapp/i);
  });

  it("shop home: shop name as title, stored tagline and neighborhood as description", () => {
    const meta = buildMetadata(input(home), local);
    expect(meta.title).toBe("Barbearia A");
    expect(meta.description).toBe("Corte e barba no centro. Centro.");
  });

  it("shop home without stored text gets a neutral generic sentence", () => {
    const meta = buildMetadata(input({ ...home, tagline: null, neighborhood: null }), local);
    expect(meta.description).toBe("Cortes e informações de Barbearia A.");
  });

  it("demo shops are labeled in the description of every public kind", () => {
    const pages: PageKind[] = [
      { ...home, demo: true },
      { kind: "shop-catalog", shopName: "Barbearia A", categoryLabel: null, demo: true },
      { kind: "shop-haircut", shopName: "Barbearia A", haircutName: "Degradê", description: "Laterais baixas.", demo: true },
    ];
    for (const page of pages) expect(String(buildMetadata(input(page), local).description), page.kind).toMatch(/\(demonstração\)$/);
    expect(String(buildMetadata(input(home), local).description)).not.toMatch(/demonstração/);
  });

  it("catalog: '<Shop> — Cortes', with the category when filtered", () => {
    const all = buildMetadata(input({ kind: "shop-catalog", shopName: "Barbearia A", categoryLabel: null, demo: false }, undefined, "/cortes"), local);
    expect(all.title).toBe("Barbearia A — Cortes");
    expect(all.description).toBe("Cortes de Barbearia A.");
    const filtered = buildMetadata(
      input({ kind: "shop-catalog", shopName: "Barbearia A", categoryLabel: "Degradê", demo: false }, undefined, "/cortes?categoria=degrade"),
      local,
    );
    expect(filtered.title).toBe("Barbearia A — Cortes: Degradê");
    expect(filtered.description).toBe("Cortes de Barbearia A na categoria Degradê.");
  });

  it("haircut: '<Corte> — <Shop>', stored description or a neutral sentence", () => {
    const page: PageKind = { kind: "shop-haircut", shopName: "Barbearia A", haircutName: "Degradê", description: "Laterais baixas.", demo: false };
    expect(buildMetadata(input(page), local).title).toBe("Degradê — Barbearia A");
    expect(buildMetadata(input(page), local).description).toBe("Laterais baixas.");
    expect(buildMetadata(input({ ...page, description: null }), local).description).toBe("Degradê na vitrine de cortes de Barbearia A.");
  });

  it("long stored text is cut at a word boundary, never over 160 characters", () => {
    const description = `${"palavra ".repeat(40)}fim`;
    const meta = buildMetadata(input({ kind: "shop-haircut", shopName: "A", haircutName: "X", description, demo: true }), local);
    const text = String(meta.description);
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text).toMatch(/palavra… \(demonstração\)$/);
  });

  it("private pages: title with the platform name, no description and no canonical", () => {
    const meta = buildMetadata(input({ kind: "private", title: "Painel" }, "a.barbearia.test", "/painel"), production);
    expect(meta.title).toBe("Painel — Barbearia Web");
    expect(meta.description).toBeUndefined();
    expect(meta.alternates).toBeUndefined();
  });
});

describe("buildMetadata: canonical URL from the trusted host", () => {
  it("http locally, https in staging and production; the port the browser used is kept", () => {
    expect(canonicalOf(local, input(home, "a.barbearia.test:3199", "/"))).toBe("http://a.barbearia.test:3199/");
    expect(canonicalOf(staging, input(home, "a.staging.example", "/cortes"))).toBe("https://a.staging.example/cortes");
    expect(canonicalOf(production, input(home, "a.barbearia.test:443", "/"))).toBe("https://a.barbearia.test/");
    expect(canonicalOf(local, input(home, "A.Barbearia.TEST", "/"))).toBe("http://a.barbearia.test/");
  });

  it("keeps the validated catalog filter in the path", () => {
    expect(canonicalOf(local, input(home, "a.barbearia.test", "/cortes?categoria=degrade"))).toBe("http://a.barbearia.test/cortes?categoria=degrade");
  });

  it.each([
    "",
    "evil.tld/x",
    "user@a.barbearia.test",
    "a.barbearia.test:99999",
    "a.barbearia.test.",
    "[::1]:3000",
    "a.barbearia.test, b.barbearia.test",
  ])("an invalid host %j yields no canonical (never a guess)", (host) => {
    expect(canonicalOf(local, input(home, host))).toBeUndefined();
  });

  it.each(["", "cortes", "//evil.tld/x", "/\\evil", "/a b", "https://evil.tld/"])("an invalid path %j yields no canonical", (path) => {
    expect(canonicalOf(local, input(home, "a.barbearia.test", path))).toBeUndefined();
  });

  it("the builder has no access to request headers: X-Forwarded-Host cannot reach it", () => {
    // The only host input is the validated one passed by the caller; forging a
    // header changes nothing because none is read here (see request-host.ts).
    expect(canonicalOf(local, input(home, "a.barbearia.test"))).toBe("http://a.barbearia.test/");
  });
});

describe("buildMetadata: robots matrix", () => {
  const noindex = { index: false, follow: false };
  it.each([
    ["local", local, noindex],
    ["staging + allow", staging, noindex],
    ["production + deny", productionDeny, noindex],
    ["production + allow", production, { index: true, follow: true }],
  ] as const)("public page in %s", (_label, env, expected) => {
    expect(buildMetadata(input(home), env).robots).toEqual(expected);
    expect(buildMetadata(input({ kind: "platform-home" }, "barbearia.test"), env).robots).toEqual(expected);
  });

  it.each([local, staging, productionDeny, production])("private pages are always noindex, nofollow", (env) => {
    expect(buildMetadata(input({ kind: "private", title: "Entrar" }, "a.barbearia.test", "/entrar"), env).robots).toEqual(noindex);
  });
});

describe("rootMetadata", () => {
  it("platform name, noindex unless indexable", () => {
    expect(rootMetadata(local)).toMatchObject({ title: "Barbearia Web", robots: { index: false, follow: false } });
    expect(rootMetadata(staging).robots).toEqual({ index: false, follow: false });
    expect(rootMetadata(production).robots).toEqual({ index: true, follow: true });
    expect(rootMetadata(parseSiteEnv({ PLATFORM_NAME: "Outro" })).title).toBe("Outro");
  });
});

describe("parseSiteEnv matrix", () => {
  it.each([
    [{}, "local", false],
    [{ SITE_INDEXING: "allow" }, "local", false],
    [{ APP_ENV: "staging", SITE_INDEXING: "allow" }, "staging", false],
    [{ APP_ENV: "production" }, "production", false],
    [{ APP_ENV: "production", SITE_INDEXING: "deny" }, "production", false],
    [{ APP_ENV: "production", SITE_INDEXING: "" }, "production", false],
    [{ APP_ENV: "production", SITE_INDEXING: "allow" }, "production", true],
  ] as const)("%j → %s, indexable %s", (source, appEnv, indexable) => {
    const env = parseSiteEnv(source);
    expect(env.appEnv).toBe(appEnv);
    expect(env.indexable).toBe(indexable);
  });

  it.each([
    [{ APP_ENV: "prod" }, "APP_ENV"],
    [{ SITE_INDEXING: "yes-please" }, "SITE_INDEXING"],
    [{ PLATFORM_CONTACT_EMAIL: "não-é-email" }, "PLATFORM_CONTACT_EMAIL"],
  ])("invalid %j fails naming only the field", (source, field) => {
    const value = Object.values(source)[0] ?? "";
    expect(() => parseSiteEnv(source)).toThrow(field);
    try {
      parseSiteEnv(source);
    } catch (error) {
      expect(String(error)).not.toContain(value);
    }
  });
});
