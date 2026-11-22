import "server-only";

import type { PublishedHaircutRow, StoredHaircutPhoto } from "@/server/db/tenant";

import { publicPhotoSchema, type PublicHaircut, type PublicPhoto } from "../contracts";

/**
 * Explicit mapping to what leaves the server: no database row is spread, so
 * ids, shop, status, position and timestamps never reach the page. A photo
 * is either a demo asset or an uploaded photo the data layer returned as
 * public (public copy + active consent); anything that does not match the
 * public contract (unknown asset, unsafe URL, empty alt) is ignored.
 */
export function toPublicHaircut(row: PublishedHaircutRow, photos: readonly StoredHaircutPhoto[]): PublicHaircut {
  const own = photos.filter((photo) => photo.haircutId === row.id);
  const find = (kind: StoredHaircutPhoto["kind"]) => toPublicPhoto(own.find((photo) => photo.kind === kind));
  const before = find("before");
  const after = find("after");
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.categorySlug !== null && row.categoryLabel !== null ? { slug: row.categorySlug, label: row.categoryLabel } : null,
    cover: find("cover"),
    beforeAfter: before && after ? { before, after } : null,
  };
}

export function toPublicHaircuts(rows: readonly PublishedHaircutRow[], photos: readonly StoredHaircutPhoto[]): PublicHaircut[] {
  return rows.map((row) => toPublicHaircut(row, photos));
}

function toPublicPhoto(photo: StoredHaircutPhoto | undefined): PublicPhoto | null {
  if (!photo) return null;
  const alt = photo.alt.trim();
  const source = photo.source;
  const candidate =
    source.type === "demo"
      ? { type: "demo" as const, asset: source.asset, alt }
      : { type: "media" as const, url: source.url, width: source.width, height: source.height, alt };
  const parsed = publicPhotoSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
