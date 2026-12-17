import "server-only";

import { and, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";

import type { Executor } from "./client";
import { withShopRls } from "./rls";
import { paymentAccounts, paymentEvents, payments, type Payment, type PaymentAccount } from "./schema-payments";
import { isUuid, type ShopId } from "./shop-id";

export type NewPayment = Pick<Payment, "bookingId" | "provider" | "idempotencyKey" | "amountCents" | "expiresAt" | "createdAt">;
export type PaymentPatch = Partial<Pick<Payment, "providerPaymentId" | "status" | "qrCode" | "paidAt" | "refundStatus" | "refundCents" | "refundAttempts" | "refundNextAttemptAt">>;

/** Payment account, charges and raw notifications of ONE shop (tenantDb(shopId).payments), under row level security. */
export function paymentStore(shopId: ShopId, db: Executor) {
  const rls = <T>(work: (tx: Executor) => Promise<T>) => withShopRls(db, shopId, work);

  return {
    activeAccount(): Promise<PaymentAccount | null> {
      return rls(async (tx) => (await tx.select().from(paymentAccounts).where(and(eq(paymentAccounts.shopId, shopId), isNull(paymentAccounts.disconnectedAt))).limit(1))[0] ?? null);
    },

    /** Replaces the active connection (one per shop): the previous one is marked disconnected in the same transaction. */
    connect(values: Omit<PaymentAccount, "id" | "shopId" | "disconnectedAt">): Promise<void> {
      return rls(async (tx) => {
        await tx.update(paymentAccounts).set({ disconnectedAt: values.connectedAt }).where(and(eq(paymentAccounts.shopId, shopId), isNull(paymentAccounts.disconnectedAt)));
        await tx.insert(paymentAccounts).values({ ...values, shopId });
      });
    },

    updateTokens(accountId: string, values: { accessTokenEnc: string; refreshTokenEnc: string | null; expiresAt: Date }): Promise<void> {
      return rls(async (tx) => {
        await tx.update(paymentAccounts).set(values).where(and(eq(paymentAccounts.shopId, shopId), eq(paymentAccounts.id, accountId)));
      });
    },

    disconnect(at: Date): Promise<boolean> {
      return rls(async (tx) => {
        const rows = await tx.update(paymentAccounts).set({ disconnectedAt: at }).where(and(eq(paymentAccounts.shopId, shopId), isNull(paymentAccounts.disconnectedAt))).returning({ id: paymentAccounts.id });
        return rows.length > 0;
      });
    },

    /** Creates the local charge once per idempotency key (a retry returns the existing row). */
    insertPayment(values: NewPayment): Promise<Payment> {
      return rls(async (tx) => {
        await tx
          .insert(payments)
          .values({ ...values, shopId, status: "pending", updatedAt: values.createdAt })
          .onConflictDoNothing({ target: payments.idempotencyKey });
        const [row] = await tx.select().from(payments).where(and(eq(payments.shopId, shopId), eq(payments.idempotencyKey, values.idempotencyKey)));
        if (!row) throw new Error("payment insert returned nothing");
        return row;
      });
    },

    findById(id: string): Promise<Payment | null> {
      if (!isUuid(id)) return Promise.resolve(null);
      return rls(async (tx) => (await tx.select().from(payments).where(and(eq(payments.shopId, shopId), eq(payments.id, id))).limit(1))[0] ?? null);
    },

    latestForBooking(bookingId: string): Promise<Payment | null> {
      if (!isUuid(bookingId)) return Promise.resolve(null);
      return rls(async (tx) => (await tx.select().from(payments).where(and(eq(payments.shopId, shopId), eq(payments.bookingId, bookingId))).orderBy(desc(payments.createdAt)).limit(1))[0] ?? null);
    },

    findByProviderId(provider: string, providerPaymentId: string, executor?: Executor): Promise<Payment | null> {
      const run = async (tx: Executor) => (await tx.select().from(payments).where(and(eq(payments.shopId, shopId), eq(payments.provider, provider), eq(payments.providerPaymentId, providerPaymentId))).for("update"))[0] ?? null;
      return executor ? withShopRls(executor, shopId, run) : rls(run);
    },

    update(id: string, patch: PaymentPatch, at: Date, executor?: Executor): Promise<Payment | null> {
      return withShopRls(executor ?? db, shopId, async (tx) => {
        const [row] = await tx.update(payments).set({ ...patch, updatedAt: at }).where(and(eq(payments.shopId, shopId), eq(payments.id, id))).returning();
        return row ?? null;
      });
    },

    /** Refunds whose next attempt is due. */
    refundsDue(now: Date): Promise<Payment[]> {
      return rls((tx) => tx.select().from(payments).where(and(eq(payments.shopId, shopId), eq(payments.refundStatus, "pending"), lte(payments.refundNextAttemptAt, now))));
    },

    /** Charges to reconcile with the provider (daily): created since `from` and not final locally. */
    toReconcile(from: Date): Promise<Payment[]> {
      return rls((tx) => tx.select().from(payments).where(and(eq(payments.shopId, shopId), sql`${payments.createdAt} >= ${from}`, inArray(payments.status, ["pending", "approved"]))));
    },

    /** Stores a raw notification once; false when it was already received (duplicate). */
    recordEvent(values: { provider: string; dedupeKey: string; resourceId: string; payload: unknown; at: Date }): Promise<boolean> {
      return rls(async (tx) => {
        const rows = await tx
          .insert(paymentEvents)
          .values({ shopId, provider: values.provider, dedupeKey: values.dedupeKey, resourceId: values.resourceId, payload: values.payload ?? {}, receivedAt: values.at })
          .onConflictDoNothing({ target: [paymentEvents.provider, paymentEvents.dedupeKey] })
          .returning({ id: paymentEvents.id });
        return rows.length > 0;
      });
    },

    markEvent(dedupeKey: string, outcome: string, at: Date): Promise<void> {
      return rls(async (tx) => {
        await tx.update(paymentEvents).set({ processedAt: at, outcome: outcome.slice(0, 60) }).where(and(eq(paymentEvents.shopId, shopId), eq(paymentEvents.dedupeKey, dedupeKey)));
      });
    },

    forgetEvent(dedupeKey: string): Promise<void> {
      return rls(async (tx) => {
        await tx.delete(paymentEvents).where(and(eq(paymentEvents.shopId, shopId), eq(paymentEvents.dedupeKey, dedupeKey), isNull(paymentEvents.processedAt)));
      });
    },

    /** Retention of raw notifications (proposal: 90 days; never in common logs). */
    purgeEvents(before: Date): Promise<number> {
      return rls(async (tx) => (await tx.delete(paymentEvents).where(and(eq(paymentEvents.shopId, shopId), lte(paymentEvents.receivedAt, before))).returning({ id: paymentEvents.id })).length);
    },
  };
}
