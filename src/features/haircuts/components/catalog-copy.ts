import type { CatalogResult } from "../contracts";

type CatalogOk = Extract<CatalogResult, { status: "ok" }>;

/** "1 corte" / "3 cortes". */
export function countHaircuts(count: number): string {
  return count === 1 ? "1 corte" : `${count} cortes`;
}

export type CatalogView = "empty-shop" | "invalid" | "no-results" | "list";

/** Which state the catalog screen shows; the data layer has already applied the filter. */
export function catalogView(result: CatalogOk): CatalogView {
  if (result.total === 0) return "empty-shop";
  if (result.problem === "invalid") return "invalid";
  if (result.problem === "unknown" || result.haircuts.length === 0) return "no-results";
  return "list";
}

/** Label of the active category, if it is one of the published ones. */
export function activeCategoryLabel(result: CatalogOk): string | null {
  const slug = result.selection.categoria;
  return slug ? (result.categories.find((category) => category.slug === slug)?.label ?? null) : null;
}

/** Text of the polite live region that announces what the list now shows. */
export function catalogSummary(result: CatalogOk): string {
  switch (catalogView(result)) {
    case "empty-shop":
      return "Esta barbearia ainda não publicou cortes.";
    case "invalid":
      return "O filtro deste link não é válido.";
    case "no-results":
      return "Nenhum corte nesta categoria.";
    case "list": {
      const count = result.haircuts.length;
      const found = `${countHaircuts(count)} ${count === 1 ? "encontrado" : "encontrados"}`;
      const label = activeCategoryLabel(result);
      return label ? `${found} em ${label}.` : `${found}.`;
    }
  }
}

/** A filter is active or invalid: the screen must offer "Limpar filtros". */
export function hasFilter(result: CatalogOk): boolean {
  return result.selection.categoria !== null || result.problem !== null;
}
