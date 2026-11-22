import "server-only";

import { randomBytes } from "node:crypto";

import { and, asc, eq, inArray, isNotNull, ne, notExists, sql, type SQL } from "drizzle-orm";

import { isSlug, slugify } from "@/lib/slug";

import type { Executor } from "./client";
import { haircutPhotos, haircuts, mediaAssets } from "./schema";
import { isUuid, type ShopId } from "./shop-id";

/** Validated haircut text from the panel (features/haircuts/panel-contracts.ts). */
export type PanelHaircutValues = {
  name: string;
  description: string | null;
  category: { label: string; slug: string } | null;
  position: number;
};
/** What a photo slot holds, for the list (no object keys, no consent details). */
export type PanelSlotSummary = { kind: "cover" | "before" | "after"; source: "demo" | "upload"; published: boolean; demoAsset: string | null };
export type PanelHaircutRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  categoryLabel: string | null;
  status: "draft" | "published";
  position: number;
  revision: number;
  updatedAt: Date;
  slots: PanelSlotSummary[];
};
export type RemoveOutcome = "deleted" | "has_uploads" | "conflict" | "not_found";

const SLUG_MAX = 80;
const toSlug = (name: string) => slugify(name).slice(0, SLUG_MAX).replace(/-+$/, "");
const withSuffix = (base: string) => `${base.slice(0, SLUG_MAX - 7).replace(/-+$/, "")}-${randomBytes(3).toString("hex")}`;
const columns = {
  id: haircuts.id,
  slug: haircuts.slug,
  name: haircuts.name,
  description: haircuts.description,
  categoryLabel: haircuts.categoryLabel,
  status: haircuts.status,
  position: haircuts.position,
  revision: haircuts.revision,
  updatedAt: haircuts.updatedAt,
};

/**
 * Tenant-scoped haircut editing for the panel (T10). Owner: editorial agent.
 * Every statement is bound to `shopId` from the closure; an id of another shop
 * behaves as missing. Mounted as `tenantDb(shopId).haircutAdmin`. Writes are
 * conditioned on the revision the person saw (a stale form changes nothing)
 * and must run inside the caller's authorized transaction (withStaffLock).
 */
export function haircutAdminStore(shopId: ShopId, db: Executor) {
  const own = (id: string): SQL => and(eq(haircuts.shopId, shopId), eq(haircuts.id, id)) ?? sql`false`;
  const ownAt = (id: string, revision: number): SQL => and(own(id), eq(haircuts.revision, revision)) ?? sql`false`;

  async function slotsOf(ids: string[]): Promise<Map<string, PanelSlotSummary[]>> {
    const map = new Map<string, PanelSlotSummary[]>();
    if (ids.length === 0) return map;
    const rows = await db
      .select({ haircutId: haircutPhotos.haircutId, kind: haircutPhotos.kind, asset: haircutPhotos.asset, publicKey: mediaAssets.publicKey })
      .from(haircutPhotos)
      .leftJoin(mediaAssets, and(eq(mediaAssets.id, haircutPhotos.mediaId), eq(mediaAssets.shopId, shopId)))
      .where(and(eq(haircutPhotos.shopId, shopId), inArray(haircutPhotos.haircutId, ids)))
      .orderBy(asc(haircutPhotos.kind));
    for (const row of rows) {
      const slot: PanelSlotSummary =
        row.asset !== null
          ? { kind: row.kind, source: "demo", published: true, demoAsset: row.asset }
          : { kind: row.kind, source: "upload", published: row.publicKey !== null, demoAsset: null };
      map.set(row.haircutId, [...(map.get(row.haircutId) ?? []), slot]);
    }
    return map;
  }

  return {
    shopId,

    /** Every haircut of the shop, drafts included, in the public order (position, then name). */
    async listForPanel(): Promise<PanelHaircutRow[]> {
      const rows = await db.select(columns).from(haircuts).where(eq(haircuts.shopId, shopId)).orderBy(asc(haircuts.position), asc(haircuts.name), asc(haircuts.id));
      const slots = await slotsOf(rows.map((row) => row.id));
      return rows.map((row) => ({ ...row, slots: slots.get(row.id) ?? [] }));
    },

    async findForPanel(id: string): Promise<PanelHaircutRow | null> {
      if (!isUuid(id)) return null;
      const [row] = await db.select(columns).from(haircuts).where(own(id)).limit(1);
      if (!row) return null;
      return { ...row, slots: (await slotsOf([row.id])).get(row.id) ?? [] };
    },

    /** Label already used by another haircut of this shop for the same category slug (P-T06). */
    async categoryLabelFor(categorySlug: string, exceptId?: string): Promise<string | null> {
      const filters: SQL[] = [eq(haircuts.shopId, shopId), eq(haircuts.categorySlug, categorySlug), isNotNull(haircuts.categoryLabel)];
      if (exceptId && isUuid(exceptId)) filters.push(ne(haircuts.id, exceptId));
      const [row] = await db.select({ label: sql<string>`min(${haircuts.categoryLabel})` }).from(haircuts).where(and(...filters));
      return row?.label ?? null;
    },

    /** Always a draft. The slug comes from the name once and never changes (shared links stay stable). */
    async create(values: PanelHaircutValues, now: Date): Promise<{ id: string; slug: string; revision: number }> {
      const base = toSlug(values.name) || "corte";
      if (!isSlug(base, SLUG_MAX)) throw new Error("Invalid haircut slug");
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const slug = attempt === 0 ? base : withSuffix(base);
        const [row] = await db
          .insert(haircuts)
          .values({
            shopId,
            slug,
            name: values.name,
            description: values.description,
            categoryLabel: values.category?.label ?? null,
            categorySlug: values.category?.slug ?? null,
            position: values.position,
            status: "draft",
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: [haircuts.shopId, haircuts.slug] })
          .returning({ id: haircuts.id, slug: haircuts.slug, revision: haircuts.revision });
        if (row) return row;
      }
      throw new Error("Could not allocate a unique haircut slug");
    },

    /** Text only (never slug or status). Null when missing, of another shop, or the revision moved on. */
    async update(id: string, expectedRevision: number, values: PanelHaircutValues, now: Date): Promise<{ revision: number } | null> {
      if (!isUuid(id)) return null;
      const [row] = await db
        .update(haircuts)
        .set({
          name: values.name,
          description: values.description,
          categoryLabel: values.category?.label ?? null,
          categorySlug: values.category?.slug ?? null,
          position: values.position,
          revision: sql`${haircuts.revision} + 1`,
          updatedAt: now,
        })
        .where(ownAt(id, expectedRevision))
        .returning({ revision: haircuts.revision });
      return row ?? null;
    },

    async setStatus(id: string, expectedRevision: number, status: "draft" | "published", now: Date): Promise<{ revision: number } | null> {
      if (!isUuid(id)) return null;
      const [row] = await db
        .update(haircuts)
        .set({ status, revision: sql`${haircuts.revision} + 1`, updatedAt: now })
        .where(ownAt(id, expectedRevision))
        .returning({ revision: haircuts.revision });
      return row ?? null;
    },

    /**
     * Deletes only while no uploaded photo occupies a slot (demo slots go with
     * the haircut). Uploaded photos must be deleted through the media service,
     * which also removes their objects.
     */
    async remove(id: string, expectedRevision: number): Promise<RemoveOutcome> {
      if (!isUuid(id)) return "not_found";
      const uploads = db
        .select({ one: sql`1` })
        .from(haircutPhotos)
        .where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.haircutId, haircuts.id), isNotNull(haircutPhotos.mediaId)));
      const deleted = await db.delete(haircuts).where(and(ownAt(id, expectedRevision), notExists(uploads))).returning({ id: haircuts.id });
      if (deleted.length > 0) return "deleted";
      const [current] = await db.select({ revision: haircuts.revision }).from(haircuts).where(own(id)).limit(1);
      if (!current) return "not_found";
      return current.revision !== expectedRevision ? "conflict" : "has_uploads";
    },
  };
}
