import "server-only";

import { and, eq, inArray, max, sql } from "drizzle-orm";

import type { Executor } from "./client";
import { withShopRls } from "./rls";
import { barberProfiles, queueItems, type QueueItem } from "./schema-agenda";
import { isUuid, type ShopId } from "./shop-id";

export type NewQueueItem = {
  barberUserId: string;
  source: "booking" | "walk_in";
  bookingId: string | null;
  customerId: string | null;
  serviceId: string | null;
  durationMinutes: number;
  createdBy: string;
  at: Date;
};

/**
 * Writes of the unified queue of ONE shop (tenantDb(shopId).queueItems).
 * Positions grow per barber; a barber's queue is serialized by locking the
 * barber profile row, so two concurrent arrivals never get the same position
 * and two "iniciar" never put two customers in the chair at once.
 */
export function queueItemStore(shopId: ShopId, db: Executor) {
  const own = (id: string) => and(eq(queueItems.shopId, shopId), eq(queueItems.id, id));

  async function lockBarber(tx: Executor, barberUserId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: barberProfiles.userId })
      .from(barberProfiles)
      .where(and(eq(barberProfiles.shopId, shopId), eq(barberProfiles.userId, barberUserId)))
      .for("update");
    return rows.length > 0;
  }

  return {
    /** Adds at the end of the barber's queue; null if the barber is not of this shop. */
    add(values: NewQueueItem): Promise<QueueItem | null> {
      if (!isUuid(values.barberUserId)) return Promise.resolve(null);
      return withShopRls(db, shopId, async (tx) => {
        if (!(await lockBarber(tx, values.barberUserId))) return null;
        const [last] = await tx
          .select({ position: max(queueItems.position) })
          .from(queueItems)
          .where(and(eq(queueItems.shopId, shopId), eq(queueItems.barberUserId, values.barberUserId)));
        const [row] = await tx
          .insert(queueItems)
          .values({
            shopId,
            barberUserId: values.barberUserId,
            source: values.source,
            bookingId: values.bookingId,
            customerId: values.customerId,
            serviceId: values.serviceId,
            durationMinutes: values.durationMinutes,
            state: "waiting",
            position: (last?.position ?? 0) + 1,
            createdBy: values.createdBy,
            createdAt: values.at,
          })
          .returning();
        return row ?? null;
      });
    },

    find(id: string): Promise<QueueItem | null> {
      if (!isUuid(id)) return Promise.resolve(null);
      return withShopRls(db, shopId, async (tx) => (await tx.select().from(queueItems).where(own(id)).limit(1))[0] ?? null);
    },

    /**
     * Starts a waiting item. Refused (null) when the barber already has
     * someone in service or the item is no longer waiting.
     */
    start(id: string, at: Date): Promise<QueueItem | null> {
      if (!isUuid(id)) return Promise.resolve(null);
      return withShopRls(db, shopId, async (tx) => {
        const [item] = await tx.select().from(queueItems).where(own(id));
        if (!item || item.state !== "waiting" || !(await lockBarber(tx, item.barberUserId))) return null;
        const busy = await tx
          .select({ id: queueItems.id })
          .from(queueItems)
          .where(and(eq(queueItems.shopId, shopId), eq(queueItems.barberUserId, item.barberUserId), eq(queueItems.state, "in_service")));
        if (busy.length > 0) return null;
        const [row] = await tx
          .update(queueItems)
          .set({ state: "in_service", startedAt: at })
          .where(and(own(id), eq(queueItems.state, "waiting")))
          .returning();
        return row ?? null;
      });
    },

    /** Finishes (done) or drops (cancelled) an open item; null if it is not open. */
    close(id: string, to: "done" | "cancelled", at: Date): Promise<QueueItem | null> {
      if (!isUuid(id)) return Promise.resolve(null);
      return withShopRls(db, shopId, async (tx) => {
        const [row] = await tx
          .update(queueItems)
          .set({ state: to, finishedAt: at })
          .where(and(own(id), inArray(queueItems.state, to === "done" ? ["in_service"] : ["waiting", "in_service"])))
          .returning();
        return row ?? null;
      });
    },

    /** Drops the waiting item of a booking that left the queue (rescheduled or cancelled after arriving). */
    closeForBooking(bookingId: string, at: Date): Promise<number> {
      if (!isUuid(bookingId)) return Promise.resolve(0);
      return withShopRls(db, shopId, async (tx) => {
        const rows = await tx
          .update(queueItems)
          .set({ state: "cancelled", finishedAt: at })
          .where(and(eq(queueItems.shopId, shopId), eq(queueItems.bookingId, bookingId), eq(queueItems.state, "waiting")))
          .returning({ id: queueItems.id });
        return rows.length;
      });
    },

    /** Barber's manual adjustment of the duration still expected ("ajustar espera"). */
    adjustDuration(id: string, durationMinutes: number): Promise<QueueItem | null> {
      if (!isUuid(id)) return Promise.resolve(null);
      return withShopRls(db, shopId, async (tx) => {
        const [row] = await tx
          .update(queueItems)
          .set({ durationMinutes })
          .where(and(own(id), inArray(queueItems.state, ["waiting", "in_service"])))
          .returning();
        return row ?? null;
      });
    },

    /** Items closed since `from` (data coverage: identified vs anonymous). */
    closedSince(from: Date) {
      return withShopRls(db, shopId, (tx) =>
        tx
          .select({ source: queueItems.source, identified: sql<boolean>`${queueItems.customerId} IS NOT NULL` })
          .from(queueItems)
          .where(and(eq(queueItems.shopId, shopId), eq(queueItems.state, "done"), sql`${queueItems.finishedAt} >= ${from}`)),
      );
    },
  };
}
