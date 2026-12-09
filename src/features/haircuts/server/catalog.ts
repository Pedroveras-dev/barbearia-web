import "server-only";

import { logger } from "@/lib/logger";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb, type TenantDb } from "@/server/db/tenant";
import { logPublicReadFailure, publicRead } from "@/server/protection/public-reads";

import {
  CATEGORY_SLUG_MAX,
  haircutInputSchema,
  isHaircutSlug,
  slugify,
  type CatalogPreview,
  type CatalogResult,
  type CatalogSelection,
  type HaircutResult,
} from "../contracts";
import { toPublicHaircut, toPublicHaircuts } from "./to-public";

type HaircutStore = TenantDb["haircuts"];
/** What the loaders read; tests replace it to simulate a database failure. */
export type CatalogReader = Pick<HaircutStore, "listPublished" | "findPublishedBySlug" | "publishedCategories" | "countPublished" | "photosOf">;
export type CatalogWriter = Pick<HaircutStore, "saveBySlug">;

const PREVIEW_MAX = 12;
const isCategorySlug = (value: string) => value.length <= CATEGORY_SLUG_MAX && isHaircutSlug(value);

/**
 * Public catalog of the shop selected by the host (published haircuts only).
 * Read-only. A malformed selection is reported and never queried; a well
 * formed category that the shop does not publish is "unknown". A read
 * failure is "unavailable", never an empty catalog.
 */
export function loadCatalog(
  shopId: ShopId,
  selection: CatalogSelection & { problem?: "invalid" | null },
  reader?: CatalogReader,
): Promise<CatalogResult> {
  return reader ? catalogWith(shopId, selection, reader) : viaPublicRead(shopId, (r) => catalogWith(shopId, selection, r), UNAVAILABLE, "catálogo");
}

async function catalogWith(shopId: ShopId, selection: CatalogSelection & { problem?: "invalid" | null }, reader: CatalogReader): Promise<CatalogResult> {
  try {
    const [categories, total] = await Promise.all([reader.publishedCategories(), reader.countPublished()]);
    const categoria = selection.categoria;
    if (selection.problem === "invalid" || (categoria !== null && !isCategorySlug(categoria))) {
      return { status: "ok", haircuts: [], categories, total, selection: { categoria: null }, problem: "invalid" };
    }
    if (categoria !== null && !categories.some((category) => category.slug === categoria)) {
      return { status: "ok", haircuts: [], categories, total, selection: { categoria }, problem: "unknown" };
    }
    const rows = await reader.listPublished({ categorySlug: categoria });
    const photos = await reader.photosOf(rows.map((row) => row.id));
    return { status: "ok", haircuts: toPublicHaircuts(rows, photos), categories, total, selection: { categoria }, problem: null };
  } catch (error) {
    logUnavailable("catálogo", error);
    return { status: "unavailable" };
  }
}

/** One published haircut by its slug; a malformed slug is not found without querying. */
export function loadHaircut(shopId: ShopId, slug: string, reader?: CatalogReader): Promise<HaircutResult> {
  if (!isHaircutSlug(slug)) return Promise.resolve({ status: "not_found" });
  return reader ? haircutWith(slug, reader) : viaPublicRead(shopId, (r) => haircutWith(slug, r), UNAVAILABLE, "corte");
}

async function haircutWith(slug: string, reader: CatalogReader): Promise<HaircutResult> {
  try {
    const row = await reader.findPublishedBySlug(slug);
    if (!row) return { status: "not_found" };
    return { status: "ok", haircut: toPublicHaircut(row, await reader.photosOf([row.id])) };
  } catch (error) {
    logUnavailable("corte", error);
    return { status: "unavailable" };
  }
}

/** First published haircuts (home page) and the published total. */
export function loadCatalogPreview(shopId: ShopId, limit = 3, reader?: CatalogReader): Promise<CatalogPreview> {
  return reader ? previewWith(limit, reader) : viaPublicRead(shopId, (r) => previewWith(limit, r), UNAVAILABLE, "prévia do catálogo");
}

async function previewWith(limit: number, reader: CatalogReader): Promise<CatalogPreview> {
  const capped = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), PREVIEW_MAX) : 3;
  try {
    const [rows, total] = await Promise.all([reader.listPublished({ limit: capped }), reader.countPublished()]);
    const photos = await reader.photosOf(rows.map((row) => row.id));
    return { status: "ok", haircuts: toPublicHaircuts(rows, photos), total };
  } catch (error) {
    logUnavailable("prévia do catálogo", error);
    return { status: "unavailable" };
  }
}

export type SaveHaircutResult =
  | { ok: true; data: { id: string; created: boolean } }
  | { ok: false; error: { code: "invalid_input"; message: string } };

/**
 * Validated write of one haircut by slug (demo seed now, editor later):
 * creates or updates it and replaces its photos atomically. Unknown fields
 * (e.g. a forged shop) are refused by the strict schema; the shop comes only
 * from `shopId`. Database errors propagate.
 */
export async function saveHaircut(shopId: ShopId, input: unknown, writer: CatalogWriter = tenantDb(shopId).haircuts): Promise<SaveHaircutResult> {
  const parsed = haircutInputSchema.safeParse(input);
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join(".") || "corte";
    return { ok: false, error: { code: "invalid_input", message: `Dados do corte inválidos (${where})` } };
  }
  const value = parsed.data;
  const data = await writer.saveBySlug({
    slug: value.slug,
    name: value.name,
    description: value.description ? value.description : null,
    category: value.category ? { label: value.category, slug: slugify(value.category) } : null,
    status: value.status,
    position: value.position,
    photos: value.photos,
  });
  return { ok: true, data };
}

const UNAVAILABLE = { status: "unavailable" } as const;

/**
 * Public reads run inside the shop's own concurrency slots on the public pool
 * (audit plan C1.3). When the shop is flooded the read is refused at once and
 * the page shows "indisponível" instead of an error.
 */
function viaPublicRead<T>(shopId: ShopId, run: (reader: CatalogReader) => Promise<T>, unavailable: T, what: string): Promise<T> {
  return publicRead(shopId, (db) => run(tenantDb(shopId, db).haircuts)).catch((error: unknown) => {
    logPublicReadFailure(`vitrine: ${what}`, shopId, error);
    return unavailable;
  });
}

function logUnavailable(what: string, error: unknown): void {
  logger.error({ area: "vitrine", erro: error instanceof Error ? error.name : "desconhecido" }, `leitura pública indisponível: ${what}`);
}
