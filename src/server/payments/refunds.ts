import "server-only";

import { logger } from "@/lib/logger";
import { appendBookingAudit } from "@/server/booking/audit";
import type { Executor } from "@/server/db/client";
import type { ShopId } from "@/server/db/shop-id";
import type { Payment } from "@/server/db/schema-payments";
import { tenantDb } from "@/server/db/tenant";

import { accessTokenFor } from "./connection";
import { depositHeld } from "./deposit";
import { refundPayment, type Fetch } from "./mercado-pago";

/** Guide 3.10: the first attempt plus 3 retries; then "failed" and the owner is alerted (panel + audit). */
export const MAX_REFUND_ATTEMPTS = 4;
const BACKOFF_MINUTES = [0, 5, 30, 120];

/**
 * Marks a refund as owed (status never silent). Executed by `processRefunds`
 * (task runner and right after the request). `cents` = full deposit or the
 * part not kept by the policy snapshot.
 */
export async function requestRefund(shopId: ShopId, payment: Payment, cents: number, now: Date, executor?: Executor): Promise<void> {
  if (payment.status !== "approved" || payment.refundStatus === "done" || cents <= 0) return;
  const amount = Math.min(cents, payment.amountCents);
  await tenantDb(shopId, executor).payments.update(payment.id, { refundStatus: "pending", refundCents: amount, refundAttempts: 0, refundNextAttemptAt: now }, now);
  if (executor) {
    await appendBookingAudit(executor, { shopId, actor: { type: "system", label: "pagamentos" }, action: "payment.refund_requested", targetRef: `reserva:${payment.bookingId}`, reason: `${amount} centavos`, at: now });
  }
}

export async function refundBookingDeposit(shopId: ShopId, bookingId: string, cents: number | "full", now: Date): Promise<void> {
  const booking = await tenantDb(shopId).booking.findById(bookingId);
  const held = booking ? await depositHeld(shopId, booking) : null;
  if (!held) return;
  await requestRefund(shopId, held.payment, Math.min(cents === "full" ? held.grossCents : cents, held.grossCents), now);
}

export type RefundRun = { done: number; retried: number; failed: number };

/** Runs due refunds of one shop with the same idempotency key on every retry (never two refunds). */
export async function processRefunds(shopId: ShopId, now: Date, fetchImpl: Fetch = fetch): Promise<RefundRun> {
  const store = tenantDb(shopId).payments;
  const due = await store.refundsDue(now);
  const run: RefundRun = { done: 0, retried: 0, failed: 0 };
  if (due.length === 0) return run;
  const auth = await accessTokenFor(shopId, now, fetchImpl);
  for (const payment of due) {
    const attempts = payment.refundAttempts + 1;
    try {
      if (!auth || !payment.providerPaymentId) throw new Error("conta_indisponivel");
      const partial = payment.refundCents !== null && payment.refundCents < payment.amountCents ? payment.refundCents : null;
      await refundPayment(fetchImpl, { accessToken: auth.token, paymentId: payment.providerPaymentId, idempotencyKey: `reembolso-${payment.id}`, amountCents: partial });
      await store.update(payment.id, { refundStatus: "done", refundAttempts: attempts, refundNextAttemptAt: null }, now);
      run.done += 1;
    } catch (error) {
      const failed = attempts >= MAX_REFUND_ATTEMPTS;
      const next = failed ? null : new Date(now.getTime() + (BACKOFF_MINUTES[attempts] ?? 120) * 60_000);
      await store.update(payment.id, { refundStatus: failed ? "failed" : "pending", refundAttempts: attempts, refundNextAttemptAt: next }, now);
      logger.warn({ area: "pix", acao: "reembolso", tentativa: attempts, erro: error instanceof Error ? error.name : "desconhecido" }, "reembolso não concluído");
      if (failed) {
        await tenantDb(shopId).booking.transaction((tx) =>
          appendBookingAudit(tx, { shopId, actor: { type: "system", label: "pagamentos" }, action: "payment.refund_failed", targetRef: `reserva:${payment.bookingId}`, at: now }),
        );
        run.failed += 1;
      } else run.retried += 1;
    }
  }
  return run;
}
