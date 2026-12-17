import "server-only";

import { logger } from "@/lib/logger";
import { appendBookingAudit } from "@/server/booking/audit";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";

import { getPaymentsConfig } from "./config";
import { accessTokenFor } from "./connection";
import { verifyMercadoPagoSignature } from "./crypto";
import { getPayment, type Fetch, type ProviderPayment } from "./mercado-pago";
import { latePayment } from "./policy";
import { requestRefund } from "./refunds";

export type WebhookResult = { status: 200 | 400 | 401 | 404 | 500; code: string };

export type WebhookRequest = {
  shopId: ShopId;
  signature: string | null;
  requestId: string | null;
  queryDataId: string | null;
  body: unknown;
  now: Date;
};

/**
 * Mercado Pago notification for one shop, received on the shop's own host
 * (the charge's notification_url), so the shop comes from the validated Host. Order: signature → deduplication (stored
 * raw, restricted) → the payment is RE-READ from the provider with the
 * shop's token (the body is never trusted) → applied once. A duplicate
 * answers 200 without effect; a failure answers 500 so the provider retries.
 */
export async function handleMercadoPagoWebhook(req: WebhookRequest, fetchImpl: Fetch = fetch): Promise<WebhookResult> {
  const config = getPaymentsConfig();
  if (!config) return { status: 404, code: "not_configured" };
  const shopId = req.shopId;

  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as { type?: unknown; action?: unknown; id?: unknown; data?: { id?: unknown } };
  const dataId = req.queryDataId ?? (typeof body.data?.id === "string" || typeof body.data?.id === "number" ? String(body.data.id) : null);
  if (!verifyMercadoPagoSignature({ header: req.signature, requestId: req.requestId, dataId, secret: config.MP_WEBHOOK_SECRET, now: req.now })) {
    return { status: 401, code: "invalid_signature" };
  }
  if (body.type !== "payment" || !dataId || !/^\d{1,20}$/.test(dataId)) return { status: 200, code: "ignored" };

  const store = tenantDb(shopId).payments;
  const dedupeKey = `${dataId}:${String(body.action ?? "")}:${String(body.id ?? req.requestId ?? "")}`.slice(0, 200);
  if (!(await store.activeAccount())) return { status: 404, code: "not_found" };
  if (!(await store.recordEvent({ provider: "mercado_pago", dedupeKey, resourceId: dataId, payload: body, at: req.now }))) return { status: 200, code: "duplicate" };

  try {
    const auth = await accessTokenFor(shopId, req.now, fetchImpl);
    if (!auth) throw new Error("conta_indisponivel");
    const outcome = await applyProviderPayment(shopId, await getPayment(fetchImpl, auth.token, dataId), req.now);
    await store.markEvent(dedupeKey, outcome, req.now);
    return { status: 200, code: outcome };
  } catch (error) {
    // Let the provider retry: forget the dedupe row so the retry is processed (applying is idempotent).
    await store.forgetEvent(dedupeKey);
    logger.error({ area: "pix", acao: "webhook", erro: error instanceof Error ? error.name : "desconhecido" }, "falha ao processar notificação");
    return { status: 500, code: "retry" };
  }
}

/**
 * Applies what the provider says about one payment (webhook and daily
 * reconciliation share it). Only an approved payment of THIS shop, for the
 * exact local amount and booking, confirms anything. Late payment: confirmed
 * if the slot is still free, otherwise refunded in full (guide 3.4).
 */
export async function applyProviderPayment(shopId: ShopId, remote: ProviderPayment, now: Date): Promise<string> {
  const db = tenantDb(shopId);
  return db.booking.transaction(async (tx) => {
    const local = await tenantDb(shopId, tx).payments.findByProviderId("mercado_pago", remote.id, tx);
    if (!local) return "unknown_payment";
    if (remote.externalReference !== local.bookingId || remote.amountCents !== local.amountCents) return "mismatch";
    if (remote.status !== "approved") {
      if (["cancelled", "rejected"].includes(remote.status) && local.status === "pending") await tenantDb(shopId, tx).payments.update(local.id, { status: remote.status === "cancelled" ? "cancelled" : "rejected" }, now, tx);
      return `status_${remote.status}`.slice(0, 40);
    }
    if (local.status === "approved") return "already_approved";
    const paid = await tenantDb(shopId, tx).payments.update(local.id, { status: "approved", paidAt: remote.approvedAt ?? now }, now, tx);
    const booking = await tenantDb(shopId, tx).booking.findById(local.bookingId);
    if (!booking || !paid) return "missing_booking";
    const bookings = tenantDb(shopId, tx).booking;
    const audit = (action: "payment.confirmed") => appendBookingAudit(tx, { shopId, actor: { type: "system", label: "pagamentos" }, action, targetRef: `reserva:${booking.id}`, at: now });

    if (booking.state === "pending_payment" && booking.holdExpiresAt && now <= booking.holdExpiresAt) {
      if (await bookings.transition(tx, booking.id, "pending_payment", booking.revision, { state: "booked", holdExpiresAt: null }, now)) {
        await audit("payment.confirmed");
        return "confirmed";
      }
    }
    if (booking.state === "pending_payment" || booking.state === "expired") {
      // Late: the exclusion constraint decides whether the slot is still free.
      const revived = await bookings.transition(tx, booking.id, booking.state, booking.revision, { state: "booked", holdExpiresAt: null }, now);
      if (latePayment(revived !== null).kind === "confirm") {
        await audit("payment.confirmed");
        return "late_confirmed";
      }
    }
    await requestRefund(shopId, paid, paid.amountCents, now, tx);
    return "refund_full";
  });
}
