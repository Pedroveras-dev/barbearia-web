import { describe, expect, it } from "vitest";

import { cancelByCustomer, findBookingByToken } from "@/server/booking/customer";
import { createBooking } from "@/server/booking/create";
import { cancelForBarberDelay, rescheduleBooking } from "@/server/booking/reschedule";
import { markArrived } from "@/server/booking/staff-ops";
import { tenantDb } from "@/server/db/tenant";
import { paidDepositCents } from "@/server/payments/connection";
import { refundBookingDeposit } from "@/server/payments/refunds";

import { agendaShop, at, bookingInput, DATE, later, type AgendaShop } from "./booking-fixtures";

/** A booking at 10:00 with its 20% deposit (R$ 7,00) paid, as the webhook leaves it. */
async function paidBooking(shop: AgendaShop, hhmm = "10:00") {
  const created = await createBooking(shop.id, bookingInput(shop, hhmm), later(0), true);
  if (!created.ok) throw new Error(created.error);
  const { booking, manageToken } = created.data;
  const payments = tenantDb(shop.id).payments;
  const payment = await payments.insertPayment({ bookingId: booking.id, provider: "mercado_pago", idempotencyKey: `reserva-${booking.id}`, amountCents: booking.depositCents!, expiresAt: booking.holdExpiresAt!, createdAt: later(0) });
  await payments.update(payment.id, { status: "approved", providerPaymentId: `mp-${booking.id}`, paidAt: later(1) }, later(1));
  const store = tenantDb(shop.id).booking;
  await store.transaction((tx) => store.transition(tx, booking.id, "pending_payment", booking.revision, { state: "booked", holdExpiresAt: null }, later(1)));
  return { token: manageToken, paymentId: payment.id };
}

const move = (token: string, hhmm: string, barberDelay = false) => ({ token, date: DATE, startsAt: at(hhmm), barberDelay });

describe("reschedule by the customer (Jp, 14/12)", () => {
  it("until T−50: full credit, normal price, same private link, no new Pix", async () => {
    const a = await agendaShop("a", { deposit: true });
    const { token, paymentId } = await paidBooking(a);
    const result = await rescheduleBooking(a.id, move(token, "14:00"), later(30), true);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.booking).toMatchObject({ state: "booked", startsAt: new Date(at("14:00")), priceCents: 3500, depositCents: 700, creditCents: 700, creditPaymentId: paymentId, discountCents: null, holdExpiresAt: null });
    const current = await findBookingByToken(a.id, token);
    expect(current?.id).toBe(result.data.booking.id);
    const old = await tenantDb(a.id).booking.findById(result.data.booking.rescheduledFromId!);
    expect(old).toMatchObject({ state: "cancelled", cancelledBy: "reschedule" });
    expect(await paidDepositCents(a.id, token)).toBe(700);

    // Cancelling the new booking in time sends the credit back to the charge actually paid.
    const cancelled = await cancelByCustomer(a.id, token, later(60), 700);
    expect(cancelled.ok && cancelled.data.money).toEqual({ refundCents: 700, retainedCents: 0 });
    await refundBookingDeposit(a.id, result.data.booking.id, 700, later(60));
    expect(await tenantDb(a.id).payments.findById(paymentId)).toMatchObject({ refundStatus: "pending", refundCents: 700 });
  });

  it("between T−50 and T: the shop keeps 50% and the rest is the credit; at T it is no longer possible", async () => {
    const a = await agendaShop("a", { deposit: true });
    const { token, paymentId } = await paidBooking(a);
    expect(await rescheduleBooking(a.id, move(token, "15:00"), later(120), true)).toEqual({ ok: false, error: "not_allowed" });
    const late = await rescheduleBooking(a.id, move(token, "15:00"), later(75), true);
    expect(late.ok && late.data.booking).toMatchObject({ depositCents: 350, creditCents: 350, state: "booked" });
    await refundBookingDeposit(a.id, late.ok ? late.data.booking.id : "", "full", later(80));
    expect(await tenantDb(a.id).payments.findById(paymentId)).toMatchObject({ refundCents: 350 });
  });

  it("as many times as the customer wants; the slot taken meanwhile changes nothing", async () => {
    const a = await agendaShop("a", { deposit: true });
    const { token } = await paidBooking(a);
    expect((await rescheduleBooking(a.id, move(token, "14:00"), later(10), true)).ok).toBe(true);
    expect((await rescheduleBooking(a.id, move(token, "16:00"), later(20), true)).ok).toBe(true);
    const third = await rescheduleBooking(a.id, move(token, "17:00"), later(30), true);
    expect(third.ok && third.data.booking).toMatchObject({ startsAt: new Date(at("17:00")), creditCents: 700 });

    const other = await createBooking(a.id, bookingInput(a, "18:00", "85977776666"), later(31), false);
    expect(other.ok).toBe(true);
    expect(await rescheduleBooking(a.id, move(token, "18:00"), later(32), true)).toEqual({ ok: false, error: "slot_taken" });
    expect(await findBookingByToken(a.id, token)).toMatchObject({ state: "booked", startsAt: new Date(at("17:00")) });
  });

  it("two reschedules at once never leave two bookings occupying the agenda", async () => {
    const a = await agendaShop("a", { deposit: true });
    const { token } = await paidBooking(a);
    const results = await Promise.all([rescheduleBooking(a.id, move(token, "14:00"), later(10), true), rescheduleBooking(a.id, move(token, "16:00"), later(10), true)]);
    expect(results.some((r) => r.ok)).toBe(true);
    const day = await tenantDb(a.id).booking.listBetween(new Date(at("00:00")), new Date(at("23:59")));
    expect(day.filter((r) => ["booked", "pending_payment"].includes(r.booking.state))).toHaveLength(1);
  });

  it("the link of shop A does nothing on shop B", async () => {
    const a = await agendaShop("a", { deposit: true });
    const b = await agendaShop("b", { deposit: true });
    const { token } = await paidBooking(a);
    expect(await rescheduleBooking(b.id, move(token, "14:00"), later(10), true)).toEqual({ ok: false, error: "not_found" });
    expect(await cancelForBarberDelay(b.id, token, later(10))).toEqual({ ok: false, error: "not_found" });
  });
});

describe("barber delay (guide §7; base of the discount: Jp, 14/12)", () => {
  async function arrivedAt10(shop: AgendaShop, deposit: boolean) {
    if (deposit) {
      const paid = await paidBooking(shop);
      const booking = await findBookingByToken(shop.id, paid.token);
      expect((await markArrived(shop.barber, booking!.id, later(120))).ok).toBe(true);
      return paid;
    }
    const created = await createBooking(shop.id, bookingInput(shop, "10:00"), later(0), false);
    if (!created.ok) throw new Error(created.error);
    expect((await markArrived(shop.barber, created.data.booking.id, later(120))).ok).toBe(true);
    return { token: created.data.manageToken, paymentId: null };
  }

  it("only after more than 15 min; reschedule with 10% off the price already booked, queue item dropped", async () => {
    const a = await agendaShop("a");
    const { token } = await arrivedAt10(a, false);
    // The price changed after the booking: the new date pays the new price, the discount uses the old one.
    expect(await tenantDb(a.id).agenda.saveOffer({ barberUserId: a.barber.userId, serviceId: a.serviceId, priceCents: 4000, durationMinutes: 30, active: true })).toBeTruthy();
    expect(await rescheduleBooking(a.id, move(token, "15:00", true), later(135), false)).toEqual({ ok: false, error: "not_allowed" });
    // An ordinary reschedule is not offered once the customer arrived.
    expect(await rescheduleBooking(a.id, move(token, "15:00"), later(136), false)).toEqual({ ok: false, error: "not_allowed" });
    const moved = await rescheduleBooking(a.id, move(token, "15:00", true), later(136), false);
    expect(moved.ok && moved.data.booking).toMatchObject({ priceCents: 3650, discountCents: 350, state: "booked" });
    expect(await tenantDb(a.id).booking.openQueue()).toHaveLength(0);
  });

  it("or the deposit back in full, never a retention", async () => {
    const a = await agendaShop("a", { deposit: true });
    const { token, paymentId } = await arrivedAt10(a, true);
    expect(await cancelForBarberDelay(a.id, token, later(130))).toEqual({ ok: false, error: "not_allowed" });
    const result = await cancelForBarberDelay(a.id, token, later(140));
    expect(result.ok && result.data).toMatchObject({ refundCents: 700, booking: { state: "cancelled", cancelledBy: "shop" } });
    await refundBookingDeposit(a.id, result.ok ? result.data.booking.id : "", "full", later(140));
    expect(await tenantDb(a.id).payments.findById(paymentId!)).toMatchObject({ refundStatus: "pending", refundCents: 700 });
    // Only one compensation: after the refund, no discounted reschedule.
    expect(await rescheduleBooking(a.id, move(token, "15:00", true), later(141), true)).toEqual({ ok: false, error: "not_allowed" });
  });
});
