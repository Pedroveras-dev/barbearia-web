import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { addDaysOff, removeDaysOff, saveAgendaSettings, saveBarber, saveOffer, saveService } from "@/server/agenda/setup";
import { loadBookingContext, loadSlots } from "@/server/booking/offer";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";

import { agendaShop, DATE, NOW } from "./booking-fixtures";

const settings = { minLeadMinutes: 60, slotStepMinutes: 30, horizonDays: 30, maxActivePerPhone: 2, depositPercent: null };

describe("owner agenda setup (guide 2.1)", () => {
  it("only the owner changes it, and every change is audited", async () => {
    const a = await agendaShop("a");
    expect(await saveAgendaSettings(a.barber, settings)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await saveAgendaSettings(a.owner, settings)).toEqual({ ok: true });
    const audits = await getDb().execute<{ n: number }>(sql`select count(*)::int as n from audit_events where shop_id = ${a.id} and action = 'agenda.settings_updated'`);
    expect(audits.rows[0]?.n).toBe(1);
  });

  it("refuses a lead under 60 min and a deposit outside 20–30%", async () => {
    const a = await agendaShop("a");
    expect((await saveAgendaSettings(a.owner, { ...settings, minLeadMinutes: 30 })).ok).toBe(false);
    expect((await saveAgendaSettings(a.owner, { ...settings, depositPercent: 10 })).ok).toBe(false);
    expect((await saveAgendaSettings(a.owner, { ...settings, depositPercent: 31 })).ok).toBe(false);
    expect((await saveAgendaSettings(a.owner, { ...settings, depositPercent: 25 })).ok).toBe(true);
  });

  it("A's owner cannot touch B's barbers, services, prices or days off", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const hours = { sun: [], mon: [["09:00", "12:00"]], tue: [], wed: [], thu: [], fri: [], sat: [] };
    expect((await saveBarber(a.owner, { userId: b.barber.userId, displayName: "Invasor", bookable: true, hours, position: 0 })).ok).toBe(false);
    expect((await saveService(a.owner, { id: b.serviceId, name: "Invasor", bufferMinutes: 0, active: true, position: 0 })).ok).toBe(false);
    expect((await saveOffer(a.owner, { barberUserId: b.barber.userId, serviceId: b.serviceId, priceCents: 1, durationMinutes: 30, active: true })).ok).toBe(false);
    expect((await addDaysOff(a.owner, { barberUserId: b.barber.userId, from: DATE, to: DATE }, NOW)).ok).toBe(false);
    const offers = await tenantDb(b.id).agenda.listOffers();
    expect(offers.every((o) => o.priceCents === 3500)).toBe(true);
    expect((await tenantDb(b.id).agenda.listServices())[0]?.name).toBe("Corte");
  });

  it("a day off removes that day's slots, and removing it brings them back", async () => {
    const a = await agendaShop("a");
    expect(await addDaysOff(a.owner, { barberUserId: a.barber.userId, from: DATE, to: DATE }, NOW)).toEqual({ ok: true });
    const context = (await loadBookingContext(a.id, false))!;
    expect(await loadSlots(a.id, context, a.barber.userId, a.serviceId, DATE, NOW)).toEqual([]);
    const [off] = await tenantDb(a.id).agenda.listTimeOff(new Date(0), new Date("2100-01-01"));
    expect(await removeDaysOff(a.owner, off!.id)).toEqual({ ok: true });
    expect((await loadSlots(a.id, context, a.barber.userId, a.serviceId, DATE, NOW))!.length).toBeGreaterThan(0);
  });

  it("refuses malformed hours and days off in the past", async () => {
    const a = await agendaShop("a");
    const bad = { sun: [], mon: [["12:00", "09:00"]], tue: [], wed: [], thu: [], fri: [], sat: [] };
    expect((await saveBarber(a.owner, { userId: a.barber.userId, displayName: "B", bookable: true, hours: bad, position: 0 })).ok).toBe(false);
    expect((await addDaysOff(a.owner, { barberUserId: a.barber.userId, from: "2026-12-01", to: "2026-12-01" }, NOW)).ok).toBe(false);
  });
});
