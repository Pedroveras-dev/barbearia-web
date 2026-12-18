import "server-only";

import { and, asc, count, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { DatabaseError } from "pg";

import type { Executor } from "./client";
import { withShopRls } from "./rls";
import { bookings, customers, queueItems, type Booking } from "./schema-agenda";
import { isUuid, type ShopId } from "./shop-id";

export type BusyRow = { barberUserId: string; startsAt: Date; endsAt: Date };
type RescheduleFields = "rescheduledFromId" | "creditPaymentId" | "creditCents" | "discountCents";
export type NewBooking = Omit<Booking, "id" | "shopId" | "arrivedAt" | "startedAt" | "finishedAt" | "cancelledAt" | "cancelledBy" | "revision" | "updatedAt" | "note" | "byAccount" | RescheduleFields> &
  Partial<Pick<Booking, RescheduleFields | "note" | "byAccount">>;
export type BookingInsertResult = { ok: true; booking: Booking } | { ok: false; reason: "slot_taken" };
export type BookingPatch = Partial<Pick<Booking, "state" | "arrivedAt" | "startedAt" | "finishedAt" | "cancelledAt" | "cancelledBy" | "holdExpiresAt" | "manageTokenHash">>;

const OCCUPYING = ["pending_payment", "booked", "arrived", "in_service"];

/** Exclusion violation of `bookings_no_overlap`: another booking took the slot (concurrency). */
function isOverlap(error: unknown): boolean {
  const cause = error instanceof Error && error.cause instanceof DatabaseError ? error.cause : error;
  return cause instanceof DatabaseError && cause.code === "23P01";
}

/**
 * Customers and bookings of ONE shop (tenantDb(shopId).booking), always under
 * row level security. Personal data stays here: it is never logged.
 */
export function bookingStore(shopId: ShopId, db: Executor) {
  const rls = <T>(work: (tx: Executor) => Promise<T>) => withShopRls(db, shopId, work);
  const own = (id: string) => and(eq(bookings.shopId, shopId), eq(bookings.id, id));

  return {
    /** Slots held between `from` and `to` (bookings that occupy the agenda, margin included). */
    busy(from: Date, to: Date): Promise<BusyRow[]> {
      return rls((tx) =>
        tx
          .select({ barberUserId: bookings.barberUserId, startsAt: bookings.startsAt, endsAt: bookings.occupiedUntil })
          .from(bookings)
          .where(and(eq(bookings.shopId, shopId), inArray(bookings.state, OCCUPYING), lt(bookings.startsAt, to), gt(bookings.occupiedUntil, from))),
      );
    },

    /**
     * Finds the customer by phone or creates it, recording the consent and the
     * activity. Locks the customer row so concurrent bookings of one phone are
     * counted one after the other (guide 2.3 limit).
     */
    async upsertCustomerForBooking(tx: Executor, values: { name: string; phone: string; consentVersion: string; at: Date }) {
      await tx
        .insert(customers)
        .values({ shopId, name: values.name, phone: values.phone, consentAt: values.at, consentVersion: values.consentVersion, lastActivityAt: values.at, createdAt: values.at })
        .onConflictDoUpdate({
          target: [customers.shopId, customers.phone],
          targetWhere: sql`${customers.phone} IS NOT NULL`,
          set: { name: values.name, consentAt: values.at, consentVersion: values.consentVersion, lastActivityAt: values.at },
        });
      const [row] = await tx
        .select({ id: customers.id, reinforcedDeposit: customers.reinforcedDeposit })
        .from(customers)
        .where(and(eq(customers.shopId, shopId), eq(customers.phone, values.phone)))
        .for("update");
      if (!row) throw new Error("customer upsert returned nothing");
      return row;
    },

    /** A customer known only by name (staff booking without phone): a new row each time, never merged. */
    async insertNamedCustomer(tx: Executor, values: { name: string; consentVersion: string; at: Date }) {
      const [row] = await tx
        .insert(customers)
        .values({ shopId, name: values.name, phone: null, consentAt: values.at, consentVersion: values.consentVersion, lastActivityAt: values.at, createdAt: values.at })
        .returning({ id: customers.id, reinforcedDeposit: customers.reinforcedDeposit });
      if (!row) throw new Error("customer insert returned nothing");
      return row;
    },

    async activeCount(tx: Executor, customerId: string, states: readonly string[], now: Date): Promise<number> {
      const [row] = await tx
        .select({ n: count() })
        .from(bookings)
        .where(and(eq(bookings.shopId, shopId), eq(bookings.customerId, customerId), inArray(bookings.state, [...states]), gt(bookings.occupiedUntil, now)));
      return row?.n ?? 0;
    },

    async insert(tx: Executor, values: NewBooking): Promise<BookingInsertResult> {
      try {
        const [row] = await tx.transaction((sp) => sp.insert(bookings).values({ ...values, shopId, updatedAt: values.createdAt }).returning());
        if (!row) throw new Error("booking insert returned nothing");
        return { ok: true, booking: row };
      } catch (error) {
        if (isOverlap(error)) return { ok: false, reason: "slot_taken" };
        throw error;
      }
    },

    /** Opens a transaction under RLS for a multi-step write (booking creation, transitions). */
    transaction<T>(work: (tx: Executor) => Promise<T>): Promise<T> {
      return rls(work);
    },

    findById(id: string): Promise<Booking | null> {
      if (!isUuid(id)) return Promise.resolve(null);
      return rls(async (tx) => (await tx.select().from(bookings).where(own(id)).limit(1))[0] ?? null);
    },

    /**
     * The bookings a customer account made itself, starting from `from`,
     * soonest first. Phones are not verified: a booking the staff made for
     * this phone, or one made before the account, never shows here.
     */
    listForCustomer(customerId: string, since: Date, from: Date): Promise<Booking[]> {
      if (!isUuid(customerId)) return Promise.resolve([]);
      return rls((tx) =>
        tx
          .select()
          .from(bookings)
          .where(and(eq(bookings.shopId, shopId), eq(bookings.customerId, customerId), eq(bookings.byAccount, true), sql`${bookings.createdAt} >= ${since}`, sql`${bookings.startsAt} >= ${from}`))
          .orderBy(asc(bookings.startsAt))
          .limit(20),
      );
    },

    /** For a new account: the customer of this phone, created if missing; an existing row (name, consent) is left as it is. */
    async ensureCustomerForAccount(tx: Executor, values: { name: string; phone: string; consentVersion: string; at: Date }) {
      await tx
        .insert(customers)
        .values({ shopId, name: values.name, phone: values.phone, consentAt: values.at, consentVersion: values.consentVersion, lastActivityAt: values.at, createdAt: values.at })
        .onConflictDoNothing();
      const [row] = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.shopId, shopId), eq(customers.phone, values.phone)));
      if (!row) throw new Error("customer insert returned nothing");
      return row;
    },

    /** The customer's private link: only the SHA-256 of the token is stored. */
    findByTokenHash(hash: string): Promise<Booking | null> {
      return rls(async (tx) => (await tx.select().from(bookings).where(and(eq(bookings.shopId, shopId), eq(bookings.manageTokenHash, hash))).limit(1))[0] ?? null);
    },

    /** Conditional transition: applied only if the booking is still in `from` with `revision` (no lost update). */
    async transition(tx: Executor, id: string, from: string, revision: number, patch: BookingPatch, at: Date): Promise<Booking | null> {
      if (!isUuid(id)) return null;
      try {
        const [row] = await tx.transaction((sp) =>
          sp
            .update(bookings)
            .set({ ...patch, updatedAt: at, revision: sql`${bookings.revision} + 1` })
            .where(and(own(id), eq(bookings.state, from), eq(bookings.revision, revision)))
            .returning(),
        );
        return row ?? null;
      } catch (error) {
        if (isOverlap(error)) return null; // e.g. a late payment re-occupying a slot already taken
        throw error;
      }
    },

    /** Bookings of the shop starting in [from, to), with the customer's name (masked phone is built by the caller). */
    listBetween(from: Date, to: Date) {
      return rls((tx) =>
        tx
          .select({ booking: bookings, customerName: customers.name, customerPhone: customers.phone })
          .from(bookings)
          .innerJoin(customers, and(eq(customers.id, bookings.customerId), eq(customers.shopId, bookings.shopId)))
          .where(and(eq(bookings.shopId, shopId), sql`${bookings.startsAt} >= ${from}`, lt(bookings.startsAt, to)))
          .orderBy(asc(bookings.startsAt)),
      );
    },

    /** Pending deposits whose hold ended (the expiry task frees the slot). */
    expiredHolds(now: Date): Promise<Booking[]> {
      return rls((tx) => tx.select().from(bookings).where(and(eq(bookings.shopId, shopId), eq(bookings.state, "pending_payment"), lt(bookings.holdExpiresAt, now))));
    },

    /** The customer's phone, only to build a WhatsApp link the staff opens themselves. */
    customerPhone(customerId: string): Promise<string | null> {
      if (!isUuid(customerId)) return Promise.resolve(null);
      return rls(async (tx) => (await tx.select({ phone: customers.phone }).from(customers).where(and(eq(customers.shopId, shopId), eq(customers.id, customerId))).limit(1))[0]?.phone ?? null);
    },

    markReinforcedDeposit(customerId: string, value: boolean): Promise<void> {
      return rls(async (tx) => {
        await tx.update(customers).set({ reinforcedDeposit: value }).where(and(eq(customers.shopId, shopId), eq(customers.id, customerId)));
      });
    },

    // ---- personal data (guide 2.8) ----

    /** Erases name and phone of customers without activity since `cutoff` and without an occupying booking. */
    anonymizeInactive(cutoff: Date, at: Date): Promise<number> {
      return rls(async (tx) => {
        const open = tx
          .select({ one: sql`1` })
          .from(bookings)
          .where(and(eq(bookings.shopId, shopId), eq(bookings.customerId, customers.id), inArray(bookings.state, OCCUPYING)));
        const rows = await tx
          .update(customers)
          .set({ name: null, phone: null, anonymizedAt: at })
          .where(and(eq(customers.shopId, shopId), isNull(customers.anonymizedAt), lt(customers.lastActivityAt, cutoff), sql`NOT EXISTS (${open})`))
          .returning({ id: customers.id });
        return rows.length;
      });
    },

    /** Exclusion on request: personal fields erased now; bookings keep only the anonymous row. */
    anonymizeCustomer(customerId: string, at: Date): Promise<boolean> {
      if (!isUuid(customerId)) return Promise.resolve(false);
      return rls(async (tx) => {
        const rows = await tx
          .update(customers)
          .set({ name: null, phone: null, anonymizedAt: at })
          .where(and(eq(customers.shopId, shopId), eq(customers.id, customerId), isNull(customers.anonymizedAt)))
          .returning({ id: customers.id });
        return rows.length > 0;
      });
    },

    // ---- unified queue (guide 2.4/2.5) ----

    openQueue(barberUserId?: string) {
      return rls(async (tx) => {
        const rows = await tx
          .select({ item: queueItems, customerName: customers.name })
          .from(queueItems)
          .leftJoin(customers, and(eq(customers.id, queueItems.customerId), eq(customers.shopId, queueItems.shopId)))
          .where(and(eq(queueItems.shopId, shopId), inArray(queueItems.state, ["waiting", "in_service"])))
          .orderBy(asc(queueItems.position), asc(queueItems.createdAt));
        return barberUserId ? rows.filter((r) => r.item.barberUserId === barberUserId) : rows;
      });
    },
  };
}
