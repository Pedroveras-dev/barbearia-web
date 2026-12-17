import "server-only";

import type { Executor } from "@/server/db/client";
import type { Booking } from "@/server/db/schema-agenda";
import type { Payment } from "@/server/db/schema-payments";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";

/**
 * The deposit a booking holds. Usually its own approved Pix charge; after a
 * reschedule, the credit carried from the first booking, still inside that
 * first charge (`credit_payment_id`): refunds always go back to the charge
 * the customer actually paid. `grossCents` = what this booking holds;
 * `netCents` = that minus what was already sent back.
 */
export type HeldDeposit = { payment: Payment; grossCents: number; netCents: number };

export async function depositHeld(shopId: ShopId, booking: Pick<Booking, "id" | "creditPaymentId" | "creditCents">, executor?: Executor): Promise<HeldDeposit | null> {
  const store = tenantDb(shopId, executor).payments;
  if (booking.creditPaymentId && booking.creditCents) {
    const payment = await store.findById(booking.creditPaymentId);
    // A charge already refunded (fully or partly) has no credit left to carry.
    if (payment?.status !== "approved" || payment.refundStatus !== null) return null;
    return { payment, grossCents: booking.creditCents, netCents: booking.creditCents };
  }
  const payment = await store.latestForBooking(booking.id);
  if (payment?.status !== "approved") return null;
  return { payment, grossCents: payment.amountCents, netCents: payment.amountCents - (payment.refundCents ?? 0) };
}
