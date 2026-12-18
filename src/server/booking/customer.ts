import "server-only";

import type { ShopId } from "@/server/db/shop-id";
import type { Booking } from "@/server/db/schema-agenda";
import { tenantDb } from "@/server/db/tenant";
import { customerCancellation, parsePaymentPolicy, type MoneySplit } from "@/server/payments/policy";

import { appendBookingAudit } from "./audit";
import { hashManageToken } from "./create";
import { canTransition, isBookingState, type BookingState } from "./state-machine";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const CUSTOMER_CANCELLABLE: readonly BookingState[] = ["pending_payment", "booked"];

/**
 * The customer's private link (/reserva/<token>): the token is the only
 * credential, so it is 256 random bits and only its SHA-256 is stored. A
 * token of another shop behaves as missing (the store filters by shop).
 */
export async function findBookingByToken(shopId: ShopId, token: string): Promise<Booking | null> {
  if (!TOKEN.test(token)) return null;
  return tenantDb(shopId).booking.findByTokenHash(hashManageToken(token));
}

export type CancelOutcome =
  | { ok: true; data: { booking: Booking; money: MoneySplit | null } }
  | { ok: false; error: "not_found" | "not_cancellable" | "conflict" };

/**
 * Customer cancels. Without a paid deposit nothing is kept. With a paid
 * deposit, the snapshot of THIS booking decides (full refund until T−50);
 * the refund itself is executed by the payments module (retries, status).
 */
export async function cancelByCustomer(shopId: ShopId, token: string, now: Date, paidCents: number | null): Promise<CancelOutcome> {
  return cancelOwnBooking(shopId, await findBookingByToken(shopId, token), now, paidCents);
}

/** The signed-in account's booking (Jp, 17/12/2026): only one this account made itself (phones are not verified). */
export async function findAccountBooking(shopId: ShopId, customerId: string, accountCreatedAt: Date, bookingId: string): Promise<Booking | null> {
  const booking = await tenantDb(shopId).booking.findById(bookingId);
  return booking && booking.customerId === customerId && booking.byAccount && booking.createdAt >= accountCreatedAt ? booking : null;
}

export async function cancelOwnBooking(shopId: ShopId, booking: Booking | null, now: Date, paidCents: number | null): Promise<CancelOutcome> {
  if (!booking) return { ok: false, error: "not_found" };
  // The customer cancels only before arriving; after that the shop handles it.
  if (!isBookingState(booking.state) || !canTransition(booking.state, "cancelled") || !CUSTOMER_CANCELLABLE.includes(booking.state)) {
    return { ok: false, error: "not_cancellable" };
  }
  const snapshot = parsePaymentPolicy((booking.policySnapshot as { payment?: unknown } | null)?.payment);
  const money = paidCents !== null && snapshot ? customerCancellation(paidCents, booking.startsAt, now, snapshot) : null;

  const store = tenantDb(shopId).booking;
  const updated = await store.transaction(async (tx) => {
    const row = await store.transition(tx, booking.id, booking.state, booking.revision, { state: "cancelled", cancelledAt: now, cancelledBy: "customer" }, now);
    if (row) {
      const reason = money ? `devolver ${money.refundCents} reter ${money.retainedCents} centavos` : undefined;
      await appendBookingAudit(tx, { shopId, actor: { type: "customer" }, action: "booking.cancelled", targetRef: `reserva:${row.id}`, reason, at: now });
    }
    return row;
  });
  return updated ? { ok: true, data: { booking: updated, money } } : { ok: false, error: "conflict" };
}
