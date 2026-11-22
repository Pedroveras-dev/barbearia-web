import "server-only";

import type { PublishedHaircutRow, StoredHaircutPhoto } from "@/server/db/tenant";

import { DEMO_ASSET, type PublicHaircut, type PublicPhoto } from "../contracts";

/**
 * Explicit mapping to what leaves the server: no database row is spread, so
 * ids, shop, status, position and timestamps never reach the page. Photos
 * with an unrecognized asset are ignored (T09 shows only demo assets).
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
  // TODO(T10 editorial agent): map uploaded photos (source "media") to the public contract.
  if (!photo || photo.source.type !== "demo" || !DEMO_ASSET.test(photo.source.asset) || photo.alt.trim() === "") return null;
  return { asset: photo.source.asset, alt: photo.alt };
}
