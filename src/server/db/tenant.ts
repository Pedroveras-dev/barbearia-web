import "server-only";

import { randomBytes } from "node:crypto";

import { and, asc, count, eq, isNotNull, notExists, sql, type SQL } from "drizzle-orm";

import { isSlug, slugify } from "@/lib/slug";

import { getDb, type Executor } from "./client";
import { haircutPhotos, haircuts, queueSettings, queueStatus, shopBranding, type Haircut } from "./schema";
import { MEDIA_LIMITS, type PublicPhotoSource } from "@/server/media/contract";
import { fitInside } from "@/server/media/dimensions";
import { showcaseUrl } from "@/server/media/public-url";

import { isUuid, type ShopId } from "./shop-id";
import { agendaStore } from "./tenant-agenda";
import { bookingStore } from "./tenant-booking";
import { haircutAdminStore } from "./tenant-haircut-admin";
import { queueItemStore } from "./tenant-queue-items";
import { mediaStore } from "./tenant-media";
import { paymentStore } from "./tenant-payments";

export type HaircutValues = { name: string };
export type NewHaircutValues = HaircutValues & { slug?: string };
export type PhotoKind = "cover" | "before" | "after";
/** Public columns of a published haircut (never status, position or timestamps). */
export type PublishedHaircutRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  categoryLabel: string | null;
  categorySlug: string | null;
};
export type StoredCategory = { slug: string; label: string; count: number };
/**
 * Photo that may be shown publicly: a demo asset, or an uploaded photo with a
 * public copy and an active consent (T10). Callers still validate the source.
 */
export type StoredHaircutPhoto = { haircutId: string; kind: PhotoKind; alt: string; source: PublicPhotoSource };
/** Already-validated write of one haircut (features/haircuts validates the input). */
export type HaircutWrite = {
  slug: string;
  name: string;
  description: string | null;
  category: { label: string; slug: string } | null;
  status: "draft" | "published";
  position: number;
  photos: { kind: PhotoKind; asset: string; alt: string }[];
};

const SLUG_MAX = 80;
const isSlugValue = (value: string) => isSlug(value, SLUG_MAX);
const toSlug = (label: string) => slugify(label).slice(0, SLUG_MAX).replace(/-+$/, "");
const withSuffix = (base: string) => `${base.slice(0, SLUG_MAX - 7).replace(/-+$/, "")}-${randomBytes(3).toString("hex")}`;
const publishedColumns = {
  id: haircuts.id,
  slug: haircuts.slug,
  name: haircuts.name,
  description: haircuts.description,
  categoryLabel: haircuts.categoryLabel,
  categorySlug: haircuts.categorySlug,
};
/** Raw stored branding; callers must resolve it (server/branding) before use. */
export type StoredBranding = { theme: unknown; content: unknown; updatedAt: Date };
/** Raw stored queue data; callers must validate it (server/queue) before use. */
export type StoredQueueStatus = { waitMinutes: number | null; paused: boolean; updatedAt: Date; revision: number };
export type QueueStatusValues = { waitMinutes: number | null; paused: boolean; updatedAt: Date };

/**
 * Tenant-scoped data access. Every statement is bound to `shopId`, which comes
 * from the closure and never from the input values. A resource of another shop
 * behaves exactly like a missing one (null / false), so ids cannot be probed.
 */
export function tenantDb(shopId: ShopId, executor?: Executor) {
  // `executor` lets a caller run these statements inside its own transaction.
  const db = executor ?? getDb();
  const ownHaircut = (id: string) => and(eq(haircuts.shopId, shopId), eq(haircuts.id, id));
  // Fails closed: if the condition could not be built, nothing matches.
  const published: SQL = and(eq(haircuts.shopId, shopId), eq(haircuts.status, "published")) ?? sql`false`;

  return {
    shopId,
    media: mediaStore(shopId, db),
    haircutAdmin: haircutAdminStore(shopId, db),
    // Fase 2 (row level security on every call): agenda, bookings, customers, unified queue.
    agenda: agendaStore(shopId, db),
    booking: bookingStore(shopId, db),
    queueItems: queueItemStore(shopId, db),
    payments: paymentStore(shopId, db),
    haircuts: {
      list(): Promise<Haircut[]> {
        return db
          .select()
          .from(haircuts)
          .where(eq(haircuts.shopId, shopId))
          .orderBy(asc(haircuts.createdAt), asc(haircuts.id));
      },

      async findById(id: string): Promise<Haircut | null> {
        if (!isUuid(id)) return null;
        const [row] = await db.select().from(haircuts).where(ownHaircut(id)).limit(1);
        return row ?? null;
      },

      /** New haircuts start as draft (never public). Slug from the name unless given; a suffix avoids collisions in the shop. */
      async create(values: NewHaircutValues): Promise<Haircut> {
        const base = values.slug ?? (toSlug(values.name) || "corte");
        if (!isSlugValue(base)) throw new Error("Invalid haircut slug");
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const slug = attempt === 0 ? base : withSuffix(base);
          const [row] = await db
            .insert(haircuts)
            .values({ shopId, name: values.name, slug })
            .onConflictDoNothing({ target: [haircuts.shopId, haircuts.slug] })
            .returning();
          if (row) return row;
        }
        throw new Error("Could not allocate a unique haircut slug");
      },

      async update(id: string, values: HaircutValues): Promise<Haircut | null> {
        if (!isUuid(id)) return null;
        const [row] = await db
          .update(haircuts)
          .set({ name: values.name, updatedAt: sql`now()` })
          .where(ownHaircut(id))
          .returning();
        return row ?? null;
      },

      /** Refused (false) while an uploaded photo holds a slot: the media flow must delete it first (T10). */
      async remove(id: string): Promise<boolean> {
        if (!isUuid(id)) return false;
        const uploads = db
          .select({ one: sql`1` })
          .from(haircutPhotos)
          .where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.haircutId, id), isNotNull(haircutPhotos.mediaId)));
        const rows = await db.delete(haircuts).where(and(ownHaircut(id), notExists(uploads))).returning({ id: haircuts.id });
        return rows.length > 0;
      },

      // ---- public catalog (T09): read-only, published only ----

      /** Published haircuts ordered by position, then name. `categorySlug` filters; `limit` caps (preview). */
      listPublished(options: { categorySlug?: string | null; limit?: number } = {}): Promise<PublishedHaircutRow[]> {
        const filters: SQL[] = [published];
        if (options.categorySlug) filters.push(eq(haircuts.categorySlug, options.categorySlug));
        const query = db
          .select(publishedColumns)
          .from(haircuts)
          .where(and(...filters))
          .orderBy(asc(haircuts.position), asc(haircuts.name), asc(haircuts.id))
          .$dynamic();
        return options.limit === undefined ? query : query.limit(options.limit);
      },

      async findPublishedBySlug(slug: string): Promise<PublishedHaircutRow | null> {
        if (!isSlugValue(slug)) return null;
        const [row] = await db.select(publishedColumns).from(haircuts).where(and(published, eq(haircuts.slug, slug))).limit(1);
        return row ?? null;
      },

      /**
       * Categories with at least one published haircut (one label per slug), in
       * the order of the shop's own list (first haircut's position), then label:
       * the filter reads like the vitrine below it (Figma C2).
       */
      async publishedCategories(): Promise<StoredCategory[]> {
        const label = sql<string>`min(${haircuts.categoryLabel})`;
        const first = sql<number>`min(${haircuts.position})`;
        const rows = await db
          .select({ slug: haircuts.categorySlug, label, count: count() })
          .from(haircuts)
          .where(and(published, isNotNull(haircuts.categorySlug)))
          .groupBy(haircuts.categorySlug)
          .orderBy(asc(first), asc(label), asc(haircuts.categorySlug));
        return rows.flatMap((row) => (row.slug === null ? [] : [{ slug: row.slug, label: row.label, count: row.count }]));
      },

      async countPublished(): Promise<number> {
        const [row] = await db.select({ value: count() }).from(haircuts).where(published);
        return row?.value ?? 0;
      },

      /**
       * Public photos of the given haircuts of this shop only; ids of another
       * shop simply match nothing. Demo assets (T09) and uploads (T10) that
       * are ready, have a public copy AND an active consent. Without media
       * storage configured, no upload is returned.
       */
      async photosOf(haircutIds: readonly string[]): Promise<StoredHaircutPhoto[]> {
        const rows = await mediaStore(shopId, db).showcasePhotos(haircutIds);
        return rows.flatMap((row): StoredHaircutPhoto[] => {
          const base = { haircutId: row.haircutId, kind: row.kind, alt: row.alt };
          if (row.asset !== null) return [{ ...base, source: { type: "demo", asset: row.asset } }];
          const url = row.publicKey === null ? null : showcaseUrl(row.publicKey);
          if (url === null || row.width === null || row.height === null) return [];
          return [{ ...base, source: { type: "media", url, ...fitInside(row.width, row.height, MEDIA_LIMITS.photo.publicMaxSide) } }];
        });
      },

      /**
       * Creates or updates the haircut with this slug and REPLACES its demo photos
       * (slots holding an upload are kept),
       * in one transaction (savepoint when already inside one). Values must be
       * validated by the caller (features/haircuts haircutInputSchema); the
       * database still checks status, position, kinds and asset format.
       */
      saveBySlug(values: HaircutWrite): Promise<{ id: string; created: boolean }> {
        if (!isSlugValue(values.slug)) return Promise.reject(new Error("Invalid haircut slug"));
        return db.transaction(async (tx) => {
          const row = {
            name: values.name,
            description: values.description,
            categoryLabel: values.category?.label ?? null,
            categorySlug: values.category?.slug ?? null,
            status: values.status,
            position: values.position,
          };
          const [saved] = await tx
            .insert(haircuts)
            .values({ shopId, slug: values.slug, ...row })
            .onConflictDoUpdate({ target: [haircuts.shopId, haircuts.slug], set: { ...row, updatedAt: sql`now()`, revision: sql`${haircuts.revision} + 1` } })
            .returning({ id: haircuts.id, created: sql<boolean>`(xmax = 0)` });
          if (!saved) throw new Error("Upsert returned no row");
          // Only demo rows are replaced: a slot holding an upload (T10) is never deleted or overwritten.
          await tx.delete(haircutPhotos).where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.haircutId, saved.id), isNotNull(haircutPhotos.asset)));
          const uploaded = new Set(await mediaStore(shopId, tx).mediaKindsOf(saved.id));
          const photos = values.photos.filter((photo) => !uploaded.has(photo.kind));
          if (photos.length > 0) {
            await tx.insert(haircutPhotos).values(photos.map((photo) => ({ shopId, haircutId: saved.id, kind: photo.kind, asset: photo.asset, alt: photo.alt })));
          }
          return { id: saved.id, created: saved.created };
        });
      },
    },

    branding: {
      async get(): Promise<StoredBranding | null> {
        const [row] = await db
          .select({ theme: shopBranding.theme, content: shopBranding.content, updatedAt: shopBranding.updatedAt })
          .from(shopBranding)
          .where(eq(shopBranding.shopId, shopId))
          .limit(1);
        return row ?? null;
      },

      /** Owner editor: replaces only the text and contacts; the theme (platform team) is kept. */
      async saveContent(content: Record<string, unknown>, now: Date): Promise<void> {
        await db
          .insert(shopBranding)
          .values({ shopId, content, updatedAt: now })
          .onConflictDoUpdate({ target: shopBranding.shopId, set: { content, updatedAt: now } });
      },
    },

    queue: {
      /** Read-only: never touches `updated_at` (reading or polling must not renew the report). */
      async getStatus(): Promise<StoredQueueStatus | null> {
        const [row] = await db
          .select({ waitMinutes: queueStatus.waitMinutes, paused: queueStatus.paused, updatedAt: queueStatus.updatedAt, revision: queueStatus.revision })
          .from(queueStatus)
          .where(eq(queueStatus.shopId, shopId))
          .limit(1);
        return row ?? null;
      },

      /** Owner editor: opening hours and the "fila cheia" threshold, already validated. */
      async saveSettings(config: Record<string, unknown>, now: Date): Promise<void> {
        await db.insert(queueSettings).values({ shopId, config, updatedAt: now }).onConflictDoUpdate({ target: queueSettings.shopId, set: { config, updatedAt: now } });
      },

      async getSettings(): Promise<unknown> {
        const [row] = await db.select({ config: queueSettings.config }).from(queueSettings).where(eq(queueSettings.shopId, shopId)).limit(1);
        return row?.config ?? null;
      },

      /**
       * Replaces the shop's report. `updatedAt` must come from the server clock
       * at the moment of the report (T08); the database checks the value ranges.
       */
      async saveStatus(values: QueueStatusValues): Promise<void> {
        const row = { waitMinutes: values.paused ? null : values.waitMinutes, paused: values.paused, updatedAt: values.updatedAt };
        await db
          .insert(queueStatus)
          .values({ shopId, ...row, revision: 1 })
          .onConflictDoUpdate({ target: queueStatus.shopId, set: { ...row, revision: sql`${queueStatus.revision} + 1` } });
      },

      /**
       * Saves only if the stored revision is still `expectedRevision` (0 = no
       * report yet), atomically. Returns the new revision, or null when someone
       * saved in between (stale form) — nothing is written in that case.
       */
      async saveStatusIfRevision(values: QueueStatusValues, expectedRevision: number): Promise<number | null> {
        const row = { waitMinutes: values.paused ? null : values.waitMinutes, paused: values.paused, updatedAt: values.updatedAt };
        const next = { ...row, revision: sql`${queueStatus.revision} + 1` };
        const rows =
          expectedRevision === 0
            ? await db
                .insert(queueStatus)
                .values({ shopId, ...row, revision: 1 })
                .onConflictDoUpdate({ target: queueStatus.shopId, set: next, setWhere: sql`${queueStatus.revision} = 0` })
                .returning({ revision: queueStatus.revision })
            : await db
                .update(queueStatus)
                .set(next)
                .where(and(eq(queueStatus.shopId, shopId), eq(queueStatus.revision, expectedRevision)))
                .returning({ revision: queueStatus.revision });
        return rows[0]?.revision ?? null;
      },

      async clearStatus(): Promise<void> {
        await db.delete(queueStatus).where(eq(queueStatus.shopId, shopId));
      },
    },
  };
}

export type TenantDb = ReturnType<typeof tenantDb>;
