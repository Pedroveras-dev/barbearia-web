import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { getDb } from "./client";
import { haircuts, queueSettings, queueStatus, shopBranding, type Haircut } from "./schema";
import { isUuid, type ShopId } from "./shop-id";

export type HaircutValues = { name: string };
/** Raw stored branding; callers must resolve it (server/branding) before use. */
export type StoredBranding = { theme: unknown; content: unknown; updatedAt: Date };
/** Raw stored queue data; callers must validate it (server/queue) before use. */
export type StoredQueueStatus = { waitMinutes: number | null; paused: boolean; updatedAt: Date };
export type QueueStatusValues = { waitMinutes: number | null; paused: boolean; updatedAt: Date };

/**
 * Tenant-scoped data access. Every statement is bound to `shopId`, which comes
 * from the closure and never from the input values. A resource of another shop
 * behaves exactly like a missing one (null / false), so ids cannot be probed.
 */
export function tenantDb(shopId: ShopId) {
  const db = getDb();
  const ownHaircut = (id: string) => and(eq(haircuts.shopId, shopId), eq(haircuts.id, id));

  return {
    shopId,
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

      async create(values: HaircutValues): Promise<Haircut> {
        const [row] = await db.insert(haircuts).values({ shopId, name: values.name }).returning();
        if (!row) throw new Error("Insert returned no row");
        return row;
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

      async remove(id: string): Promise<boolean> {
        if (!isUuid(id)) return false;
        const rows = await db.delete(haircuts).where(ownHaircut(id)).returning({ id: haircuts.id });
        return rows.length > 0;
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
    },

    queue: {
      /** Read-only: never touches `updated_at` (reading or polling must not renew the report). */
      async getStatus(): Promise<StoredQueueStatus | null> {
        const [row] = await db
          .select({ waitMinutes: queueStatus.waitMinutes, paused: queueStatus.paused, updatedAt: queueStatus.updatedAt })
          .from(queueStatus)
          .where(eq(queueStatus.shopId, shopId))
          .limit(1);
        return row ?? null;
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
          .values({ shopId, ...row })
          .onConflictDoUpdate({ target: queueStatus.shopId, set: row });
      },

      async clearStatus(): Promise<void> {
        await db.delete(queueStatus).where(eq(queueStatus.shopId, shopId));
      },
    },
  };
}

export type TenantDb = ReturnType<typeof tenantDb>;
