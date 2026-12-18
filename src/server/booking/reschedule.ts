import "server-only";

import { randomBytes } from "node:crypto";

import { addMinutes, localDateOf } from "@/server/agenda/time";
import type { Booking } from "@/server/db/schema-agenda";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { depositHeld } from "@/server/payments/deposit";
import {
  barberIsLate,
  customerReschedule,
  DEFAULT_PAYMENT_POLICY,
  delayDiscountCents,
  depositFor,
  parsePaymentPolicy,
  rescheduledPriceCents,
  shopCancellation,
  type MoneySplit,
  type PaymentPolicy,
} from "@/server/payments/policy";

import { appendBookingAudit } from "./audit";
import { hashManageToken } from "./create";
import { findBookingByToken } from "./customer";
import { loadBookingContext, loadSlots } from "./offer";

export type RescheduleError = "not_found" | "not_allowed" | "invalid_input" | "not_available" | "slot_taken" | "conflict";
export type RescheduleResult = { ok: true; data: { booking: Booking } } | { ok: false; error: RescheduleError };
export type RescheduleInput = { token: string; date: string; startsAt: string; barberDelay: boolean };

const policyOf = (booking: Booking): PaymentPolicy => parsePaymentPolicy((booking.policySnapshot as { payment?: unknown } | null)?.payment) ?? DEFAULT_PAYMENT_POLICY;

/** Barber delay (guide §7): arrived, not started, more than 15 min after max(T, arrival). */
export function isBarberDelayed(booking: Booking, now: Date): boolean {
  return booking.state === "arrived" && barberIsLate(booking.startsAt, booking.arrivedAt, booking.startedAt, now, policyOf(booking));
}

/** What the customer may do now on the private page (the server checks again on submit). */
export function rescheduleMode(booking: Booking, now: Date): "normal" | "barber_delay" | null {
  if (booking.state === "booked" && now < booking.startsAt) return "normal";
  return isBarberDelayed(booking, now) ? "barber_delay" : null;
}

class Rollback extends Error {
  constructor(readonly code: RescheduleError) {
    super(code);
  }
}

/**
 * Reschedule by the customer (Jp, 14/12: as many times as the customer wants,
 * normal price of the new date). Same barber and service; the new start must
 * be free NOW. The paid deposit becomes credit: in full until T−50, then the
 * snapshot's share is kept by the shop (guide §7). After a barber delay the
 * credit is always in full and the price gets the discount on the price of
 * the cut already booked (Jp, 14/12). No new Pix is charged when there is a
 * credit: the credit is the new booking's deposit.
 *
 * One transaction: the old booking is closed (conditional on its revision)
 * and gives its private link to the new one, so the customer keeps the same
 * address; a slot taken meanwhile rolls everything back.
 */
export async function rescheduleBooking(shopId: ShopId, input: RescheduleInput, now: Date, paymentsReady: boolean): Promise<RescheduleResult> {
  const old = await findBookingByToken(shopId, input.token);
  if (!old) return { ok: false, error: "not_found" };
  const mode = rescheduleMode(old, now);
  if (!mode || (mode === "barber_delay") !== input.barberDelay) return { ok: false, error: "not_allowed" };
  const startsAt = new Date(input.startsAt);
  if (Number.isNaN(startsAt.getTime()) || localDateOf(startsAt) !== input.date) return { ok: false, error: "invalid_input" };

  const policy = policyOf(old);
  const held = await depositHeld(shopId, old);
  let money: MoneySplit = { refundCents: 0, retainedCents: 0 };
  let creditCents = held?.netCents ?? 0;
  if (held && mode === "normal") {
    const outcome = customerReschedule(held.netCents, old.startsAt, now, policy);
    if (!outcome.allowed) return { ok: false, error: "not_allowed" };
    creditCents = outcome.creditCents;
    money = { refundCents: 0, retainedCents: outcome.retainedCents };
  }

  const context = await loadBookingContext(shopId, paymentsReady);
  const offer = context?.offers.find((o) => o.barberId === old.barberUserId)?.services.find((s) => s.serviceId === old.serviceId);
  if (!context || !offer) return { ok: false, error: "not_available" };
  const slots = await loadSlots(shopId, context, old.barberUserId, old.serviceId, input.date, now);
  if (!slots?.some((s) => s.getTime() === startsAt.getTime())) return { ok: false, error: "slot_taken" };

  const discountCents = mode === "barber_delay" ? delayDiscountCents(old.priceCents, policy) : 0;
  const priceCents = rescheduledPriceCents(offer.priceCents, discountCents);
  // The credit cannot exceed the new price (the database refuses a deposit above it): the shop handles that case.
  if (creditCents > priceCents) return { ok: false, error: "not_allowed" };

  const store = tenantDb(shopId).booking;
  try {
    const booking = await store.transaction(async (tx) => {
      const closed = await store.transition(
        tx,
        old.id,
        old.state,
        old.revision,
        { state: "cancelled", cancelledAt: now, cancelledBy: "reschedule", manageTokenHash: hashManageToken(randomBytes(32).toString("base64url")) },
        now,
      );
      if (!closed) throw new Rollback("conflict");
      await tenantDb(shopId, tx).queueItems.closeForBooking(old.id, now);

      const withCredit = creditCents > 0 && held !== null;
      const reinforced = (old.policySnapshot as { reinforced?: unknown } | null)?.reinforced === true;
      const freshDeposit = !withCredit && context.deposit ? depositFor(priceCents, context.deposit, reinforced) : null;
      const inserted = await store.insert(tx, {
        barberUserId: old.barberUserId,
        serviceId: old.serviceId,
        customerId: old.customerId,
        note: old.note,
        byAccount: old.byAccount,
        startsAt,
        endsAt: addMinutes(startsAt, offer.durationMinutes),
        occupiedUntil: addMinutes(startsAt, offer.durationMinutes + offer.bufferMinutes),
        state: freshDeposit !== null ? "pending_payment" : "booked",
        priceCents,
        depositCents: withCredit ? creditCents : freshDeposit,
        policySnapshot: { ...(old.policySnapshot as object), agenda: context.config },
        holdExpiresAt: freshDeposit !== null && context.deposit ? addMinutes(now, context.deposit.pixHoldMinutes) : null,
        manageTokenHash: old.manageTokenHash,
        createdAt: now,
        rescheduledFromId: old.id,
        creditPaymentId: withCredit ? held.payment.id : null,
        creditCents: withCredit ? creditCents : null,
        discountCents: discountCents > 0 ? discountCents : null,
      });
      if (!inserted.ok) throw new Rollback("slot_taken");
      const reason = `nova reserva ${inserted.booking.id}; crédito ${creditCents} reter ${money.retainedCents} desconto ${discountCents} centavos${mode === "barber_delay" ? "; atraso do barbeiro" : ""}`;
      await appendBookingAudit(tx, { shopId, actor: { type: "customer" }, action: "booking.rescheduled", targetRef: `reserva:${old.id}`, reason, at: now });
      return inserted.booking;
    });
    return { ok: true, data: { booking } };
  } catch (error) {
    if (error instanceof Rollback) return { ok: false, error: error.code };
    throw error;
  }
}

export type DelayRefundResult = { ok: true; data: { booking: Booking; refundCents: number } } | { ok: false; error: "not_found" | "not_allowed" | "conflict" };

/**
 * The other compensation of a barber delay: cancel with the deposit back in
 * full (it is the shop's fault: never a retention). The refund itself is run
 * by the payments module, like any cancellation by the shop.
 */
export async function cancelForBarberDelay(shopId: ShopId, token: string, now: Date): Promise<DelayRefundResult> {
  const booking = await findBookingByToken(shopId, token);
  if (!booking) return { ok: false, error: "not_found" };
  if (!isBarberDelayed(booking, now)) return { ok: false, error: "not_allowed" };
  const held = await depositHeld(shopId, booking);
  const refundCents = held ? shopCancellation(held.netCents).refundCents : 0;
  const store = tenantDb(shopId).booking;
  const row = await store.transaction(async (tx) => {
    const updated = await store.transition(tx, booking.id, booking.state, booking.revision, { state: "cancelled", cancelledAt: now, cancelledBy: "shop" }, now);
    if (!updated) return null;
    await tenantDb(shopId, tx).queueItems.closeForBooking(booking.id, now);
    await appendBookingAudit(tx, { shopId, actor: { type: "customer" }, action: "booking.cancelled", targetRef: `reserva:${booking.id}`, reason: `atraso do barbeiro; devolver ${refundCents} centavos`, at: now });
    return updated;
  });
  return row ? { ok: true, data: { booking: row, refundCents } } : { ok: false, error: "conflict" };
}
