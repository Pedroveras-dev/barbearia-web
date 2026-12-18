import "server-only";

import { formatBrl } from "@/lib/money";
import { formatLocalDateLong, formatLocalTime, localDateOf } from "@/server/agenda/time";
import { findBookingByToken } from "@/server/booking/customer";
import { bookableDates, loadBookingContext, loadSlots, type BookingContext } from "@/server/booking/offer";
import { BOOKING_STATE_LABEL, isBookingState } from "@/server/booking/state-machine";
import type { Booking } from "@/server/db/schema-agenda";
import { tenantDb } from "@/server/db/tenant";
import { isPixReady } from "@/server/payments/connection";
import type { HostShop } from "@/server/tenant/resolve";

import type { BookingSearch } from "../contracts";

export type ServiceChoice = { serviceId: string; name: string; price: string; priceCents: number; duration: string };
export type BarberChoice = { barberId: string; name: string; services: ServiceChoice[] };
export type SlotChoice = { value: string; label: string };
export type BookingPage =
  | { status: "off" }
  | {
      status: "choose";
      barbers: BarberChoice[];
      /** Bookable days (up to 14), so the customer can pick a day before any slot is loaded. */
      dates: { value: string; label: string }[];
      deposit: { percent: number; holdMinutes: number } | null;
      selected: null | { barber: BarberChoice; service: ServiceChoice; date: string; dates: { value: string; label: string }[]; slots: SlotChoice[] };
    };

const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "short", day: "2-digit", month: "2-digit" });
const durationLabel = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : `${minutes} min`);

function toChoices(context: BookingContext): BarberChoice[] {
  return context.offers.map((o) => ({
    barberId: o.barberId,
    name: o.barberName,
    services: o.services.map((s) => ({ serviceId: s.serviceId, name: s.name, price: formatBrl(s.priceCents), priceCents: s.priceCents, duration: durationLabel(s.durationMinutes) })),
  }));
}

/** Staff booking for a customer: no deposit, any free start from now; a barber sees only their own agenda. */
export type StaffViewer = { userId: string; role: "owner" | "barber" };

/** Everything the booking page shows, from the URL selection; invalid selections fall back to the list. */
export async function loadBookingPage(shop: HostShop, search: BookingSearch, now: Date, staff?: StaffViewer): Promise<BookingPage> {
  const context = await loadBookingContext(shop.id, staff ? false : await isPixReady(shop.id));
  if (!context || context.offers.length === 0) return { status: "off" };
  const barbers = toChoices(context).filter((b) => !staff || staff.role === "owner" || b.barberId === staff.userId);
  if (barbers.length === 0) return { status: "off" };
  const deposit = context.deposit ? { percent: context.deposit.depositPercent, holdMinutes: context.deposit.pixHoldMinutes } : null;
  const dates = bookableDates(context.config, now);
  const dateChoices = dates.slice(0, 14).map((d) => ({ value: d, label: shortDate.format(new Date(`${d}T12:00:00-03:00`)) }));
  const barber = barbers.find((b) => b.barberId === search.barbeiro);
  const service = barber?.services.find((s) => s.serviceId === search.servico);
  if (!barber || !service) return { status: "choose", barbers, dates: dateChoices, deposit, selected: null };

  const date = search.data && dates.includes(search.data) ? search.data : localDateOf(now);
  const slots = (await loadSlots(shop.id, context, barber.barberId, service.serviceId, date, now, staff ? 0 : undefined)) ?? [];
  return {
    status: "choose",
    barbers,
    dates: dateChoices,
    deposit,
    selected: {
      barber,
      service,
      date,
      dates: dateChoices,
      slots: slots.map((s) => ({ value: s.toISOString(), label: formatLocalTime(s) })),
    },
  };
}

export type ManagedBooking = {
  state: string;
  stateLabel: string;
  when: string;
  barber: string;
  service: string;
  price: string;
  deposit: string | null;
  discount: string | null;
  cancellable: boolean;
  awaitingPayment: boolean;
};

type Names = { barbers: { userId: string; displayName: string }[]; services: { id: string; name: string }[] };

export function loadNames(shop: HostShop): Promise<Names> {
  const agenda = tenantDb(shop.id).agenda;
  return Promise.all([agenda.listBarbers(), agenda.listServices()]).then(([barbers, services]) => ({ barbers, services }));
}

/** The customer's private page (/reserva/<token>): only what the customer needs, nothing about other bookings. */
export async function loadManagedBooking(shop: HostShop, token: string) {
  const booking = await findBookingByToken(shop.id, token);
  if (!booking || !isBookingState(booking.state)) return null;
  return { booking, view: toManagedView(booking, await loadNames(shop)) };
}

/** What the customer sees of one of their bookings (private link or account). */
export function toManagedView(booking: Booking, { barbers, services }: Names): ManagedBooking {
  const state = isBookingState(booking.state) ? booking.state : "cancelled";
  return {
    state,
    stateLabel: BOOKING_STATE_LABEL[state],
    when: `${formatLocalDateLong(localDateOf(booking.startsAt))}, às ${formatLocalTime(booking.startsAt)}`,
    barber: barbers.find((b) => b.userId === booking.barberUserId)?.displayName ?? "—",
    service: services.find((s) => s.id === booking.serviceId)?.name ?? "—",
    price: formatBrl(booking.priceCents),
    deposit: booking.depositCents !== null ? formatBrl(booking.depositCents) : null,
    discount: booking.discountCents ? formatBrl(booking.discountCents) : null,
    cancellable: booking.state === "booked" || booking.state === "pending_payment",
    awaitingPayment: booking.state === "pending_payment",
  };
}

/** Registered services with price and duration for the home page (Jp, 17/12/2026); empty when booking is off. */
export async function loadServiceMenu(shop: HostShop): Promise<BarberChoice[]> {
  try {
    const context = await loadBookingContext(shop.id, false);
    return context ? toChoices(context).filter((b) => b.services.length > 0) : [];
  } catch {
    return []; // the home page never fails because of the menu
  }
}
