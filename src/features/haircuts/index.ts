// Public surface of the haircut catalog feature (T09). Owner: integration.
// Data side (server/catalog.ts) and screens (components/*) are implemented
// against src/features/haircuts/contracts.ts.
export { CatalogPreviewSection } from "./components/catalog-preview-section";
export { HaircutCatalog } from "./components/haircut-catalog";
export { HaircutDetail } from "./components/haircut-detail";
export { loadCatalog, loadCatalogPreview, loadHaircut } from "./server/catalog";
export {
  catalogHref,
  isHaircutSlug,
  parseCatalogSearch,
  type CatalogPreview,
  type CatalogResult,
  type CatalogSelection,
  type HaircutResult,
  type PublicCategory,
  type PublicHaircut,
} from "./contracts";
