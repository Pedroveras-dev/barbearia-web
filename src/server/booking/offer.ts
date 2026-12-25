import "server-only";

import { dayGrid } from "@/server/agenda/availability";
import { resolveAgendaConfig, resolveBarberHours, type AgendaConfig } from "@/server/agenda/policy";
import { addDays, isLocalDate, localDateOf, zonedInstant, type LocalDate } from "@/server/agenda/time";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { parsePaymentPolicy, pixLeadMinutes, type PaymentPolicy } from "@/server/payments/policy";

/** What a visitor may see to book: public names, services, prices and durations. Never usernames or ids of users beyond the opaque one. */
export type PublicOffer = {
  barberId: string;
  barberName: string;
  services: { serviceId: string; name: string; priceCents: number; durationMinutes: number; bufferMinutes: number }[];
};
export type BookingContext = {
  config: AgendaConfig;
  /** Pix deposit required: a valid payment policy AND a connected payment account (Fase 3). */
  deposit: PaymentPolicy | null;
  offers: PublicOffer[];
  /** Service ids in the shop's own order (position, then name), for lists that merge barbers. */
  serviceOrder?: string[];
  /** Weekdays (0 = Sunday) on which at least one bookable barber works; days off are not offered. */
  openWeekdays?: number[];
};

const WEEKDAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/**
 * Loads the bookable offer of a shop. Null when the agenda is not configured
 * (nothing is offered: no invented defaults). `paymentsReady` says whether the
 * shop's Pix account is connected; without it no deposit is charged.
 */
export async function loadBookingContext(shopId: ShopId, paymentsReady: boolean): Promise<BookingContext | null> {
  const agenda = tenantDb(shopId).agenda;
  const settings = await agenda.getSettings();
  const config = resolveAgendaConfig(settings?.config);
  if (!config) return null;
  const policy = paymentsReady ? parsePaymentPolicy(settings?.paymentPolicy) : null;
  const [barbers, offers] = await Promise.all([agenda.listBarbers({ bookableOnly: true }), agenda.listOffers({ activeOnly: true })]);
  const list = barbers
    .map((barber) => ({
      barberId: barber.userId,
      barberName: barber.displayName,
      services: offers
        .filter((o) => o.barberUserId === barber.userId)
        .map((o) => ({ serviceId: o.serviceId, name: o.serviceName, priceCents: o.priceCents, durationMinutes: o.durationMinutes, bufferMinutes: o.bufferMinutes })),
    }))
    .filter((b) => b.services.length > 0);
  const working = new Set(list.map((b) => b.barberId));
  const openWeekdays = new Set<number>();
  for (const barber of barbers) {
    const hours = working.has(barber.userId) ? resolveBarberHours(barber.hours) : null;
    if (hours) for (const [day, intervals] of Object.entries(hours)) if (intervals.length > 0) openWeekdays.add(WEEKDAY_INDEX[day] ?? -1);
  }
  return { config, deposit: policy, offers: list, serviceOrder: [...new Set(offers.map((o) => o.serviceId))], openWeekdays: [...openWeekdays] };
}

export const leadFor = (context: BookingContext) => (context.deposit ? pixLeadMinutes(context.deposit, context.config.minLeadMinutes) : context.config.minLeadMinutes);

/** Local dates a visitor may pick: today up to the horizon. */
export function bookableDates(config: AgendaConfig, now: Date): LocalDate[] {
  const today = localDateOf(now);
  return Array.from({ length: config.horizonDays + 1 }, (_, i) => addDays(today, i));
}

export function isBookableDate(config: AgendaConfig, date: string, now: Date): date is LocalDate {
  return isLocalDate(date) && bookableDates(config, now).includes(date);
}

/**
 * Free starts of one barber and service on one date, from the database at
 * this instant (time off, busy bookings). The same function re-checks the
 * chosen start when the booking is written.
 */
export async function loadSlots(shopId: ShopId, context: BookingContext, barberId: string, serviceId: string, date: string, now: Date, leadMinutes = leadFor(context)): Promise<Date[] | null> {
  const grid = await loadSlotGrid(shopId, context, barberId, serviceId, date, now, leadMinutes);
  return grid ? grid.filter((slot) => slot.free).map((slot) => slot.startsAt) : null;
}

/** The whole grid of the day, free and taken starts (the booking page shows taken ones crossed out). */
export async function loadSlotGrid(shopId: ShopId, context: BookingContext, barberId: string, serviceId: string, date: string, now: Date, leadMinutes = leadFor(context)): Promise<{ startsAt: Date; free: boolean }[] | null> {
  if (!isBookableDate(context.config, date, now)) return null;
  const offer = context.offers.find((o) => o.barberId === barberId)?.services.find((s) => s.serviceId === serviceId);
  if (!offer) return null;
  const db = tenantDb(shopId);
  const barber = await db.agenda.findBarber(barberId);
  if (!barber) return null;
  const from = zonedInstant(date, 0);
  const to = zonedInstant(date, 24 * 60 + 8 * 60); // margin past midnight for long services
  const [timeOff, busy] = await Promise.all([db.agenda.listTimeOff(from, to, barberId), db.booking.busy(from, to)]);
  return dayGrid({
    date,
    hours: resolveBarberHours(barber.hours),
    timeOff,
    busy: busy.filter((b) => b.barberUserId === barberId),
    durationMinutes: offer.durationMinutes,
    bufferMinutes: offer.bufferMinutes,
    stepMinutes: context.config.slotStepMinutes,
    leadMinutes,
    now,
  });
}
