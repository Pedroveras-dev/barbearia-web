import { describe, expect, it } from "vitest";

import { activeCategoryLabel, catalogSummary, catalogView, countHaircuts, hasFilter } from "@/features/haircuts/components/catalog-copy";
import type { CatalogResult, PublicHaircut } from "@/features/haircuts/contracts";
import { findDemoAsset } from "@/features/haircuts/demo-assets/registry";

type Ok = Extract<CatalogResult, { status: "ok" }>;

const cut = (slug: string): PublicHaircut => ({ slug, name: slug, description: null, category: { slug: "degrade", label: "Degradê" }, cover: null, beforeAfter: null });
const categories = [
  { slug: "classico", label: "Clássico", count: 1 },
  { slug: "degrade", label: "Degradê", count: 2 },
];
const ok = (patch: Partial<Ok>): Ok => ({
  status: "ok",
  haircuts: [cut("a"), cut("b"), cut("c")],
  categories,
  total: 3,
  selection: { categoria: null },
  problem: null,
  ...patch,
});

describe("catalog screen copy", () => {
  it("counts in Portuguese singular and plural", () => {
    expect(countHaircuts(1)).toBe("1 corte");
    expect(countHaircuts(0)).toBe("0 cortes");
    expect(countHaircuts(3)).toBe("3 cortes");
  });

  it("no filter: the summary counts the list", () => {
    expect(catalogView(ok({}))).toBe("list");
    expect(catalogSummary(ok({}))).toBe("3 cortes encontrados.");
    expect(hasFilter(ok({}))).toBe(false);
  });

  it("an active category names the category and offers clearing", () => {
    const result = ok({ haircuts: [cut("a"), cut("b")], selection: { categoria: "degrade" } });
    expect(activeCategoryLabel(result)).toBe("Degradê");
    expect(catalogSummary(result)).toBe("2 cortes encontrados em Degradê.");
    expect(catalogSummary(ok({ haircuts: [cut("a")], selection: { categoria: "classico" } }))).toBe("1 corte encontrado em Clássico.");
    expect(hasFilter(result)).toBe(true);
  });

  it("a well-formed but unknown category is a zero-results state, never the full list", () => {
    const result = ok({ haircuts: [], selection: { categoria: "inexistente" }, problem: "unknown" });
    expect(catalogView(result)).toBe("no-results");
    expect(catalogSummary(result)).toBe("Nenhum corte nesta categoria.");
    expect(activeCategoryLabel(result)).toBeNull();
    expect(hasFilter(result)).toBe(true);
  });

  it("a malformed link is reported as invalid and offers clearing", () => {
    const result = ok({ selection: { categoria: null }, problem: "invalid" });
    expect(catalogView(result)).toBe("invalid");
    expect(catalogSummary(result)).toBe("O filtro deste link não é válido.");
    expect(hasFilter(result)).toBe(true);
  });

  it("a shop without published haircuts says so, whatever the filter", () => {
    for (const patch of [{}, { problem: "invalid" as const }, { selection: { categoria: "degrade" }, problem: "unknown" as const }]) {
      const result = ok({ haircuts: [], categories: [], total: 0, ...patch });
      expect(catalogView(result)).toBe("empty-shop");
      expect(catalogSummary(result)).toBe("Esta barbearia ainda não publicou cortes.");
    }
  });
});

describe("demo asset registry", () => {
  it("knows the six demonstration keys", () => {
    for (const key of ["corte-classico", "degrade-capa", "degrade-antes", "degrade-depois", "barba-capa", "social-capa"]) {
      expect(findDemoAsset(`demo:${key}`)).toBeTruthy();
    }
  });

  it("unknown or tricky keys render no image", () => {
    for (const key of ["demo:inexistente", "demo:", "corte-classico", "constructor", "__proto__", "toString", "demo:CORTE-CLASSICO"]) {
      expect(findDemoAsset(key)).toBeNull();
    }
  });
});
