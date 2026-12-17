import "server-only";

import { availableStarts } from "@/server/agenda/availability";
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
};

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
  return { config, deposit: policy, offers: list };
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
  if (!isBookableDate(context.config, date, now)) return null;
  const offer = context.offers.find((o) => o.barberId === barberId)?.services.find((s) => s.serviceId === serviceId);
  if (!offer) return null;
  const db = tenantDb(shopId);
  const barber = await db.agenda.findBarber(barberId);
  if (!barber) return null;
  const from = zonedInstant(date, 0);
  const to = zonedInstant(date, 24 * 60 + 8 * 60); // margin past midnight for long services
  const [timeOff, busy] = await Promise.all([db.agenda.listTimeOff(from, to, barberId), db.booking.busy(from, to)]);
  return availableStarts({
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
