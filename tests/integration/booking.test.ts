import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { cancelByCustomer, findBookingByToken } from "@/server/booking/customer";
import { createBooking } from "@/server/booking/create";
import { loadBookingContext, loadSlots } from "@/server/booking/offer";

import { agendaShop, at, bookingInput, DATE, later, NOW } from "./booking-fixtures";

describe("public booking (guide 2.2/2.3)", () => {
  it("books a free slot with price and duration from the shop's offer, never from the browser", async () => {
    const a = await agendaShop("a");
    const result = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.booking).toMatchObject({ state: "booked", priceCents: 3500, depositCents: null, holdExpiresAt: null });
    expect(result.data.booking.occupiedUntil.getTime() - result.data.booking.startsAt.getTime()).toBe(40 * 60_000);
    expect(result.data.manageToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.data.booking.manageTokenHash).not.toContain(result.data.manageToken);
  });

  it("never offers nor accepts a start less than 60 min ahead", async () => {
    const a = await agendaShop("a");
    const context = await loadBookingContext(a.id, false);
    const slots = (await loadSlots(a.id, context!, a.barber.userId, a.serviceId, DATE, NOW))!.map((d) => d.toISOString());
    expect(slots).not.toContain(at("08:30"));
    expect(slots).toContain(at("09:00"));
    expect(await createBooking(a.id, bookingInput(a, "08:30"), NOW, false)).toEqual({ ok: false, error: "slot_taken" });
  });

  it("two simultaneous requests for the same slot: one booking, one 409", async () => {
    const a = await agendaShop("a");
    const results = await Promise.all([
      createBooking(a.id, bookingInput(a, "11:00", "85911112222"), NOW, false),
      createBooking(a.id, bookingInput(a, "11:00", "85933334444"), NOW, false),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === "slot_taken")).toHaveLength(1);
  });

  it("the database refuses an overlapping booking even if the code skips the check", async () => {
    const a = await agendaShop("a");
    const first = await createBooking(a.id, bookingInput(a, "12:00"), NOW, false);
    expect(first.ok).toBe(true);
    const store = tenantDb(a.id).booking;
    const customer = first.ok ? first.data.booking.customerId : "";
    const raw = await store.transaction((tx) =>
      store.insert(tx, {
        barberUserId: a.barber.userId,
        serviceId: a.serviceId,
        customerId: customer,
        startsAt: new Date(at("12:30")), // the first one occupies until 12:40 (margin)
        endsAt: new Date(at("13:00")),
        occupiedUntil: new Date(at("13:10")),
        state: "booked",
        priceCents: 3500,
        depositCents: null,
        policySnapshot: {},
        holdExpiresAt: null,
        manageTokenHash: "x".repeat(64),
        createdAt: NOW,
      }),
    );
    expect(raw).toEqual({ ok: false, reason: "slot_taken" });
  });

  it("guide 2.3: at most 2 active bookings per phone, also under concurrency", async () => {
    const a = await agendaShop("a");
    const results = await Promise.all(["09:00", "10:00", "11:00", "12:00"].map((h) => createBooking(a.id, bookingInput(a, h, "(85) 97777-6666"), NOW, false)));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok && r.error === "limit_reached")).toHaveLength(2);
  });

  it("a cancelled booking frees the slot and no longer counts for the limit", async () => {
    const a = await agendaShop("a", { maxActivePerPhone: 1 });
    const first = await createBooking(a.id, bookingInput(a, "14:00"), NOW, false);
    if (!first.ok) throw new Error(first.error);
    expect((await createBooking(a.id, bookingInput(a, "15:00"), NOW, false)).ok).toBe(false);
    expect((await cancelByCustomer(a.id, first.data.manageToken, later(5), null)).ok).toBe(true);
    expect((await createBooking(a.id, bookingInput(a, "14:00", "85911112222"), later(6), false)).ok).toBe(true);
    expect((await cancelByCustomer(a.id, first.data.manageToken, later(7), null))).toEqual({ ok: false, error: "not_cancellable" });
  });

  it("the public page needs a phone; refuses a malformed phone, a long note and a start that is not on the chosen date", async () => {
    const a = await agendaShop("a");
    expect(await createBooking(a.id, { ...bookingInput(a, "10:00"), phone: null }, NOW, false)).toEqual({ ok: false, error: "invalid_input" });
    expect(await createBooking(a.id, { ...bookingInput(a, "10:00"), phone: "  " }, NOW, false)).toEqual({ ok: false, error: "invalid_input" });
    expect(await createBooking(a.id, { ...bookingInput(a, "10:00"), note: "x".repeat(301) }, NOW, false)).toEqual({ ok: false, error: "invalid_input" });
    expect(await createBooking(a.id, bookingInput(a, "10:00", "12345"), NOW, false)).toEqual({ ok: false, error: "invalid_input" });
    expect(await createBooking(a.id, { ...bookingInput(a, "10:00"), date: "2026-12-15" }, NOW, false)).toEqual({ ok: false, error: "invalid_input" });
  });

  it("an unconfigured agenda offers nothing (no invented defaults)", async () => {
    const a = await agendaShop("a");
    await getDb().execute(sql`delete from agenda_settings where shop_id = ${a.id}`);
    expect(await loadBookingContext(a.id, false)).toBeNull();
    expect(await createBooking(a.id, bookingInput(a, "10:00"), NOW, false)).toEqual({ ok: false, error: "not_available" });
  });

  it("with payments ready, the deposit is 20% rounded up and the slot is held for 30 min (Pix lead 90 min)", async () => {
    const a = await agendaShop("a", { deposit: true });
    expect(await createBooking(a.id, bookingInput(a, "09:00"), NOW, true)).toEqual({ ok: false, error: "slot_taken" });
    const result = await createBooking(a.id, bookingInput(a, "09:30"), NOW, true);
    expect(result.ok && result.data.booking).toMatchObject({ state: "pending_payment", depositCents: 700, holdExpiresAt: later(30) });
  });
});

describe("isolation between shops A and B (bookings)", () => {
  it("A's booking, token and customer are invisible from B; B's ids are refused in A", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const booked = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    if (!booked.ok) throw new Error(booked.error);
    expect(await tenantDb(b.id).booking.findById(booked.data.booking.id)).toBeNull();
    expect(await findBookingByToken(b.id, booked.data.manageToken)).toBeNull();
    expect(await cancelByCustomer(b.id, booked.data.manageToken, NOW, null)).toEqual({ ok: false, error: "not_found" });
    expect(await tenantDb(b.id).booking.listBetween(later(-600), later(6000))).toEqual([]);
    // tampered ids: B's barber/service in a booking of A
    expect(await createBooking(a.id, { ...bookingInput(a, "11:00"), barberId: b.barber.userId }, NOW, false)).toEqual({ ok: false, error: "not_available" });
    expect(await createBooking(a.id, { ...bookingInput(a, "11:00"), serviceId: b.serviceId }, NOW, false)).toEqual({ ok: false, error: "not_available" });
    // the same phone is a separate customer per shop: A's limit does not count in B
    expect((await createBooking(b.id, bookingInput(b, "10:00"), NOW, false)).ok).toBe(true);
  });

  it("agenda writes of A cannot touch B (profiles, offers, days off)", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    expect(await tenantDb(a.id).agenda.saveBarber({ userId: b.barber.userId, displayName: "Intruso", bookable: true, hours: {}, position: 0 })).toBe(false);
    expect(await tenantDb(a.id).agenda.saveOffer({ barberUserId: b.barber.userId, serviceId: b.serviceId, priceCents: 1, durationMinutes: 5, active: true })).toBe(false);
    expect(await tenantDb(a.id).agenda.saveService({ id: b.serviceId, name: "Trocado", bufferMinutes: 0, active: true, position: 0 })).toBeNull();
    expect(await tenantDb(a.id).agenda.addTimeOff({ barberUserId: b.barber.userId, startsAt: NOW, endsAt: later(60), createdBy: a.owner.userId, at: NOW })).toBeNull();
    const bOffers = await tenantDb(b.id).agenda.listOffers();
    expect(bOffers.every((o) => o.priceCents === 3500)).toBe(true);
  });
});
