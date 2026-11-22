// Public surface of the haircut catalog feature (T09) and of the showcase
// management in the panel (T10). Owner: integration (T09) / editorial (T10).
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

// ---- panel (T10, owner only) ----
export { HaircutAdminList, parseListNotice } from "./components/panel/haircut-admin-list";
export { HaircutEditor } from "./components/panel/haircut-editor";
export { HaircutForm } from "./components/panel/haircut-form";
export { loadPanelCatalog, loadPanelHaircut } from "./server/admin";
export { loadSlotViews, toPanelHaircutView } from "./server/panel-photos";
export { checkUploadFile, formFields, parseLogoUpload, UPLOAD_FIELD } from "./panel-contracts";
export type { PanelActionResult } from "./panel-types";
