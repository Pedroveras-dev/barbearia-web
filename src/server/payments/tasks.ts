import "server-only";

import { logger } from "@/lib/logger";
import { appendBookingAudit } from "@/server/booking/audit";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";

import { accessTokenFor } from "./connection";
import { getPayment, type Fetch } from "./mercado-pago";
import { processRefunds, type RefundRun } from "./refunds";
import { applyProviderPayment } from "./webhook";

const DAY = 24 * 3600_000;
/** Proposal (to confirm): raw notifications kept 90 days; customers' data 12 months after the last activity (guide 2.8). */
export const EVENT_RETENTION_DAYS = 90;
export const CUSTOMER_RETENTION_DAYS = 365;

/**
 * Deposits not paid within the hold: the booking expires and the slot is
 * free again. The provider charge expires by itself at the same instant
 * (date_of_expiration). A payment arriving later is handled as late payment.
 * Never skipped because the task ran late: it applies whatever is overdue.
 */
export async function expireHolds(shopId: ShopId, now: Date): Promise<number> {
  const store = tenantDb(shopId).booking;
  let expired = 0;
  for (const booking of await store.expiredHolds(now)) {
    const row = await store.transaction(async (tx) => {
      const moved = await store.transition(tx, booking.id, "pending_payment", booking.revision, { state: "expired" }, now);
      if (moved) await appendBookingAudit(tx, { shopId, actor: { type: "system", label: "tarefas" }, action: "booking.expired", targetRef: `reserva:${booking.id}`, at: now });
      return moved;
    });
    if (row) expired += 1;
  }
  return expired;
}

export type Divergence = { paymentId: string; local: string; remote: string; applied: string };

/**
 * Daily reconciliation (guide 3.3): every non-final charge of the last 2
 * days is re-read from the provider; an approval the webhook missed is
 * applied now, and any divergence is reported (never silently fixed).
 */
export async function reconcile(shopId: ShopId, now: Date, fetchImpl: Fetch = fetch): Promise<Divergence[]> {
  const store = tenantDb(shopId).payments;
  const charges = (await store.toReconcile(new Date(now.getTime() - 2 * DAY))).filter((p) => p.providerPaymentId);
  if (charges.length === 0) return [];
  const auth = await accessTokenFor(shopId, now, fetchImpl);
  if (!auth) return charges.map((p) => ({ paymentId: p.id, local: p.status, remote: "conta_indisponivel", applied: "nenhum" }));
  const divergences: Divergence[] = [];
  for (const local of charges) {
    try {
      const remote = await getPayment(fetchImpl, auth.token, local.providerPaymentId!);
      const same = (remote.status === "approved") === (local.status === "approved") && remote.amountCents === local.amountCents;
      if (same) continue;
      const applied = await applyProviderPayment(shopId, remote, now);
      divergences.push({ paymentId: local.id, local: local.status, remote: remote.status, applied });
    } catch (error) {
      divergences.push({ paymentId: local.id, local: local.status, remote: error instanceof Error ? error.name : "erro", applied: "nenhum" });
    }
  }
  return divergences;
}

export type ShopTaskRun = { expired: number; refunds: RefundRun; anonymized: number; eventsPurged: number; divergences: Divergence[] };

/** Everything periodic of one shop. Each part is independent: one failing does not skip the others. */
export async function runShopTasks(shopId: ShopId, now: Date, options: { reconcile: boolean }, fetchImpl: Fetch = fetch): Promise<ShopTaskRun> {
  const run: ShopTaskRun = { expired: 0, refunds: { done: 0, retried: 0, failed: 0 }, anonymized: 0, eventsPurged: 0, divergences: [] };
  const step = async (name: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      logger.error({ area: "tarefas", etapa: name, erro: error instanceof Error ? error.name : "desconhecido" }, "tarefa falhou");
    }
  };
  await step("expirar", async () => void (run.expired = await expireHolds(shopId, now)));
  await step("reembolsos", async () => void (run.refunds = await processRefunds(shopId, now, fetchImpl)));
  await step("anonimizar", async () => void (run.anonymized = await tenantDb(shopId).booking.anonymizeInactive(new Date(now.getTime() - CUSTOMER_RETENTION_DAYS * DAY), now)));
  await step("eventos", async () => void (run.eventsPurged = await tenantDb(shopId).payments.purgeEvents(new Date(now.getTime() - EVENT_RETENTION_DAYS * DAY))));
  if (options.reconcile) await step("conciliar", async () => void (run.divergences = await reconcile(shopId, now, fetchImpl)));
  return run;
}
