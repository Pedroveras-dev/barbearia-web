import "server-only";

import { formatBrl } from "@/lib/money";
import { formatLocalDateLong, formatLocalTime, localDateOf, weekdayIndex } from "@/server/agenda/time";
import { findBookingByToken } from "@/server/booking/customer";
import { bookableDates, loadBookingContext, loadSlotGrid, type BookingContext } from "@/server/booking/offer";
import { BOOKING_STATE_LABEL, isBookingState } from "@/server/booking/state-machine";
import { tenantDb } from "@/server/db/tenant";
import { isPixReady } from "@/server/payments/connection";
import type { HostShop } from "@/server/tenant/resolve";

import type { BookingSearch } from "../contracts";

export type ServiceChoice = { serviceId: string; name: string; price: string; priceCents: number; duration: string };
export type BarberChoice = { barberId: string; name: string; services: ServiceChoice[] };
export type SlotChoice = { value: string; label: string };
/** A start of the day's grid; taken ones are shown crossed out (Figma C7), with nothing about whose booking it is. */
export type GridSlot = SlotChoice & { free: boolean };
export type BookingPage =
  | { status: "off" }
  | {
      status: "choose";
      barbers: BarberChoice[];
      /** Bookable days (up to 14), so the customer can pick a day before any slot is loaded. */
      dates: { value: string; label: string }[];
      deposit: { percent: number; holdMinutes: number } | null;
      selected: null | { barber: BarberChoice; service: ServiceChoice; date: string; dates: { value: string; label: string }[]; slots: SlotChoice[]; grid: GridSlot[] };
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
  // Figma C7: only days the shop works (a closed day would only say "no free time").
  const open = context.openWeekdays;
  const dateChoices = dates.filter((d) => !open || open.includes(weekdayIndex(d))).slice(0, 14).map((d) => ({ value: d, label: shortDate.format(new Date(`${d}T12:00:00-03:00`)) }));
  const barber = barbers.find((b) => b.barberId === search.barbeiro);
  const service = barber?.services.find((s) => s.serviceId === search.servico);
  if (!barber || !service) return { status: "choose", barbers, dates: dateChoices, deposit, selected: null };

  const date = search.data && dates.includes(search.data) ? search.data : (dateChoices[0]?.value ?? localDateOf(now));
  const grid = ((await loadSlotGrid(shop.id, context, barber.barberId, service.serviceId, date, now, staff ? 0 : undefined)) ?? []).map((s) => ({ value: s.startsAt.toISOString(), label: formatLocalTime(s.startsAt), free: s.free }));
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
      slots: grid.filter((s) => s.free).map(({ value, label }) => ({ value, label })),
      grid,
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

/** The customer's private page (/reserva/<token>): only what the customer needs, nothing about other bookings. */
export async function loadManagedBooking(shop: HostShop, token: string) {
  const booking = await findBookingByToken(shop.id, token);
  if (!booking || !isBookingState(booking.state)) return null;
  const agenda = tenantDb(shop.id).agenda;
  const [barbers, services] = await Promise.all([agenda.listBarbers(), agenda.listServices()]);
  const view: ManagedBooking = {
    state: booking.state,
    stateLabel: BOOKING_STATE_LABEL[booking.state],
    when: `${formatLocalDateLong(localDateOf(booking.startsAt))}, às ${formatLocalTime(booking.startsAt)}`,
    barber: barbers.find((b) => b.userId === booking.barberUserId)?.displayName ?? "—",
    service: services.find((s) => s.id === booking.serviceId)?.name ?? "—",
    price: formatBrl(booking.priceCents),
    deposit: booking.depositCents !== null ? formatBrl(booking.depositCents) : null,
    discount: booking.discountCents ? formatBrl(booking.discountCents) : null,
    cancellable: booking.state === "booked" || booking.state === "pending_payment",
    awaitingPayment: booking.state === "pending_payment",
  };
  return { booking, view };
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
