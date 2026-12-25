import { z } from "zod";

import { isSlug, SLUG_PATTERN as SLUG, slugify } from "@/lib/slug";

/**
 * Public haircut catalog contract (T09). Owner of this file: integration
 * (shared by the data layer and the screens). Decisions (Jp, 21/11/2026):
 * free categories per shop, states draft | published (only published is
 * public; "retirar da publicação" = back to draft), manual position with
 * ties by name. Price, duration and availability are Phase 2 (DECISOES §6).
 */

export { slugify };
export const CATEGORY_SLUG_MAX = 64;
export const HAIRCUT_SLUG_MAX = 80;

export const isHaircutSlug = (value: string) => isSlug(value, HAIRCUT_SLUG_MAX);
const isCategorySlug = (value: string) => isSlug(value, CATEGORY_SLUG_MAX);

// ---------- URL selection (/cortes?categoria=…) ----------

export type CatalogSelection = { categoria: string | null };
export type ParsedSelection = CatalogSelection & { problem: "invalid" | null };

/**
 * The URL is the only source of the selection, so copying, reloading or
 * Back/Forward always rebuild it. Empty → no filter. Malformed → reported
 * ("invalid") and never used in a query. Unknown parameters are ignored.
 */
export function parseCatalogSearch(params: Record<string, string | string[] | undefined>): ParsedSelection {
  const raw = params.categoria;
  const first = Array.isArray(raw) ? raw[0] : raw;
  const value = (first ?? "").trim().toLowerCase();
  if (!value) return { categoria: null, problem: null };
  return isCategorySlug(value) ? { categoria: value, problem: null } : { categoria: null, problem: "invalid" };
}

/** Canonical link of a selection. */
export function catalogHref(selection: CatalogSelection): string {
  return selection.categoria ? `/cortes?categoria=${encodeURIComponent(selection.categoria)}` : "/cortes";
}

// ---------- public data (what leaves the server) ----------

export const PHOTO_KINDS = ["cover", "before", "after"] as const;
/** T09 accepts only identified demonstration assets; T10 adds authorized uploads. */
export const DEMO_ASSET = /^demo:[a-z0-9-]{1,64}$/;
/** Public URL of an uploaded photo: a site path (local storage) or an https URL (R2), never a data/javascript URL. */
const MEDIA_URL = /^(?:\/(?!\/)|https:\/\/)[^\s"'<>\\]{1,2000}$/;
const altText = z.string().min(1).max(200);
const side = z.number().int().min(1).max(10000);

/**
 * A showcase photo is either an identified demonstration illustration (shown
 * with "Imagem de demonstração") or an uploaded photo with a public copy AND
 * an active consent (T10). Nothing else can leave the server.
 */
export const publicPhotoSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("demo"), asset: z.string().regex(DEMO_ASSET), alt: altText }),
  z.object({ type: z.literal("media"), url: z.string().regex(MEDIA_URL), width: side, height: side, alt: altText }),
]);
export const publicHaircutSchema = z.object({
  slug: z.string().regex(SLUG).max(HAIRCUT_SLUG_MAX),
  name: z.string().min(1).max(80),
  description: z.string().max(500).nullable(),
  category: z.object({ slug: z.string().regex(SLUG).max(CATEGORY_SLUG_MAX), label: z.string().min(1).max(40) }).nullable(),
  cover: publicPhotoSchema.nullable(),
  /** Present only when both photos of the pair exist. */
  beforeAfter: z.object({ before: publicPhotoSchema, after: publicPhotoSchema }).nullable(),
});
export const publicCategorySchema = z.object({ slug: z.string(), label: z.string(), count: z.number().int().positive() });

export type PublicPhoto = z.infer<typeof publicPhotoSchema>;
export type PublicHaircut = z.infer<typeof publicHaircutSchema>;
export type PublicCategory = z.infer<typeof publicCategorySchema>;

export type CatalogResult =
  | {
      status: "ok";
      haircuts: PublicHaircut[];
      /** Categories with at least one published haircut (for the filter), in the order of the shop's list. */
      categories: PublicCategory[];
      /** Total published haircuts of the shop, regardless of the filter. */
      total: number;
      selection: CatalogSelection;
      /** "invalid": malformed URL value; "unknown": well formed but no such category is published. */
      problem: "invalid" | "unknown" | null;
    }
  | { status: "unavailable" };

export type HaircutResult = { status: "ok"; haircut: PublicHaircut } | { status: "not_found" } | { status: "unavailable" };
export type CatalogPreview = { status: "ok"; haircuts: PublicHaircut[]; total: number } | { status: "unavailable" };

// ---------- write contract (seed now, editor later) ----------

export const haircutInputSchema = z
  .object({
    slug: z.string().regex(SLUG).max(HAIRCUT_SLUG_MAX),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).optional(),
    category: z.string().trim().min(1).max(40).optional(),
    status: z.enum(["draft", "published"]),
    position: z.number().int().min(0).max(9999),
    photos: z
      .array(z.object({ kind: z.enum(PHOTO_KINDS), asset: z.string().regex(DEMO_ASSET), alt: z.string().trim().min(1).max(200) }).strict())
      .max(3)
      .refine((photos) => new Set(photos.map((p) => p.kind)).size === photos.length, "uma foto por tipo"),
  })
  .strict()
  .refine((input) => !input.category || slugify(input.category).length > 0, "categoria sem letras ou números");
export type HaircutInput = z.infer<typeof haircutInputSchema>;
