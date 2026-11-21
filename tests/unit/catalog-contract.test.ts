import { describe, expect, it } from "vitest";

import { catalogHref, isHaircutSlug, parseCatalogSearch, slugify } from "@/features/haircuts/contracts";

describe("parseCatalogSearch — the URL is the source of the selection", () => {
  it("no parameter or an empty one means no filter", () => {
    expect(parseCatalogSearch({})).toEqual({ categoria: null, problem: null });
    expect(parseCatalogSearch({ categoria: "" })).toEqual({ categoria: null, problem: null });
    expect(parseCatalogSearch({ categoria: "   " })).toEqual({ categoria: null, problem: null });
  });

  it("a valid category slug is accepted (trimmed, lower case)", () => {
    expect(parseCatalogSearch({ categoria: " Degrade " })).toEqual({ categoria: "degrade", problem: null });
    expect(parseCatalogSearch({ categoria: "barba-e-bigode" })).toEqual({ categoria: "barba-e-bigode", problem: null });
  });

  it("repeated parameter: the first value wins", () => {
    expect(parseCatalogSearch({ categoria: ["social", "degrade"] })).toEqual({ categoria: "social", problem: null });
  });

  it.each([["<script>"], ["a b"], ["../x"], ["x".repeat(65)], ["degradê"], ["-x"], ["x--y"]])(
    "a malformed value (%s) is reported, never used in a query",
    (value) => {
      expect(parseCatalogSearch({ categoria: value })).toEqual({ categoria: null, problem: "invalid" });
    },
  );

  it("unknown parameters are ignored", () => {
    expect(parseCatalogSearch({ shopId: "x", ordem: "preco", categoria: "social" })).toEqual({ categoria: "social", problem: null });
  });
});

describe("catalogHref — canonical link for a selection", () => {
  it("no filter → /cortes; a category → ?categoria=", () => {
    expect(catalogHref({ categoria: null })).toBe("/cortes");
    expect(catalogHref({ categoria: "degrade" })).toBe("/cortes?categoria=degrade");
  });

  it("round trip: parsing the link gives the same selection", () => {
    const href = catalogHref({ categoria: "barba-e-bigode" });
    const params = Object.fromEntries(new URL(href, "http://x.test").searchParams);
    expect(parseCatalogSearch(params)).toEqual({ categoria: "barba-e-bigode", problem: null });
  });
});

describe("slugify — free category names and haircut names become URL slugs", () => {
  it.each([
    ["Degradê", "degrade"],
    ["Barba & Bigode", "barba-bigode"],
    ["  Corte Social  ", "corte-social"],
    ["Navalha  clássica!", "navalha-classica"],
    ["Ç ã õ é", "c-a-o-e"],
  ])("%s → %s", (label, slug) => {
    expect(slugify(label)).toBe(slug);
  });

  it("returns an empty string when nothing usable remains (callers must reject it)", () => {
    expect(slugify("!!!")).toBe("");
  });
});

describe("isHaircutSlug — detail route parameter", () => {
  it.each([["navalha-classica", true], ["corte-1", true], ["Navalha", false], ["a/b", false], ["", false], ["x".repeat(81), false]])(
    "%s → %s",
    (value, ok) => {
      expect(isHaircutSlug(value)).toBe(ok);
    },
  );
});
