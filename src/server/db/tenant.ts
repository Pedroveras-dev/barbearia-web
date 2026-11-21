import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { getDb, type Executor } from "./client";
import { haircuts, queueSettings, queueStatus, shopBranding, type Haircut } from "./schema";
import { isUuid, type ShopId } from "./shop-id";

export type HaircutValues = { name: string };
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
          .select({ waitMinutes: queueStatus.waitMinutes, paused: queueStatus.paused, updatedAt: queueStatus.updatedAt, revision: queueStatus.revision })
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
