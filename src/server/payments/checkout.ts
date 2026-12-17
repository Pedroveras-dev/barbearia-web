import "server-only";

import { logger } from "@/lib/logger";
import type { ShopId } from "@/server/db/shop-id";
import type { Booking } from "@/server/db/schema-agenda";
import type { Payment } from "@/server/db/schema-payments";
import { tenantDb } from "@/server/db/tenant";

import { accessTokenFor } from "./connection";
import { createPixPayment, type Fetch } from "./mercado-pago";

export type Checkout =
  | { kind: "pix"; qrCode: string; amountCents: number; expiresAt: Date }
  | { kind: "paid"; amountCents: number }
  | { kind: "expired" }
  | { kind: "unavailable" };

/**
 * Pix charge of a booking waiting for its deposit. Created once (idempotency
 * key = booking id, reused by every retry), on the shop's own account, with
 * the provider expiry equal to the local hold. The amount is the booking's
 * deposit snapshot, never recomputed. `notificationUrl` is the webhook on
 * the shop's own host (https://<shop host>/api/webhooks/pix).
 */
export async function ensurePixCharge(shopId: ShopId, booking: Booking, notificationUrl: string, now: Date, fetchImpl: Fetch = fetch): Promise<Checkout> {
  const store = tenantDb(shopId).payments;
  const existing = await store.latestForBooking(booking.id);
  if (existing?.status === "approved") return { kind: "paid", amountCents: existing.amountCents };
  if (booking.state !== "pending_payment" || !booking.holdExpiresAt || booking.depositCents === null) return { kind: "unavailable" };
  if (booking.holdExpiresAt <= now) return { kind: "expired" };
  if (existing?.qrCode && existing.status === "pending") return { kind: "pix", qrCode: existing.qrCode, amountCents: existing.amountCents, expiresAt: existing.expiresAt };

  const auth = await accessTokenFor(shopId, now, fetchImpl);
  if (!auth) return { kind: "unavailable" };
  const local: Payment =
    existing ??
    (await store.insertPayment({ bookingId: booking.id, provider: "mercado_pago", idempotencyKey: `reserva-${booking.id}`, amountCents: booking.depositCents, expiresAt: booking.holdExpiresAt, createdAt: now }));
  try {
    const remote = await createPixPayment(fetchImpl, {
      accessToken: auth.token,
      idempotencyKey: local.idempotencyKey,
      amountCents: local.amountCents,
      description: "Sinal de reserva",
      externalReference: booking.id,
      // The API requires a payer e-mail; customers give only name and phone (guide 2.8).
      payerEmail: `reserva-${booking.id.slice(0, 8)}@reservas.invalid`,
      expiresAt: local.expiresAt,
      notificationUrl,
    });
    if (remote.amountCents !== local.amountCents || remote.externalReference !== booking.id || !remote.qrCode) {
      logger.error({ area: "pix", acao: "cobranca", motivo: "resposta_divergente" }, "cobrança Pix divergente");
      return { kind: "unavailable" };
    }
    await store.update(local.id, { providerPaymentId: remote.id, qrCode: remote.qrCode }, now);
    return { kind: "pix", qrCode: remote.qrCode, amountCents: local.amountCents, expiresAt: local.expiresAt };
  } catch (error) {
    logger.error({ area: "pix", acao: "cobranca", erro: error instanceof Error ? error.name : "desconhecido" }, "falha ao criar cobrança Pix");
    return { kind: "unavailable" };
  }
}
