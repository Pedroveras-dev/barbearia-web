import "server-only";

import { maskBrPhone } from "@/lib/br-phone";
import { formatBrl } from "@/lib/money";
import { resolveAgendaConfig, resolveBarberHours } from "@/server/agenda/policy";
import { addDays, formatLocalTime, localDateOf, zonedInstant } from "@/server/agenda/time";
import { waitForNewArrival, type WaitItem } from "@/server/agenda/wait-estimate";
import { listStaff } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import type { WeeklyHours } from "@/server/queue/opening-hours";
import { BOOKING_STATE_LABEL, isBookingState } from "@/server/booking/state-machine";
import { tenantDb } from "@/server/db/tenant";
import { DEFAULT_TOLERANCE_MINUTES } from "@/server/db/tenant-agenda";
import { parsePaymentPolicy } from "@/server/payments/policy";

export type DayBooking = { id: string; time: string; customer: string; phone: string; service: string; barber: string; barberId: string; state: string; stateLabel: string; deposit: string | null; noShowAllowed: boolean; forgivable: boolean; note: string | null; toleranceMinutes: number; absentFrom: string };
export type QueueRow = { id: string; barberId: string; barber: string; customer: string; durationMinutes: number; state: "waiting" | "in_service"; source: string; startedAt: string | null };
export type BarberQueue = { barberId: string; barber: string; waitMinutes: number; items: QueueRow[] };

export type OwnerSetup = {
  settings: { minLeadMinutes: number; slotStepMinutes: number; horizonDays: number; maxActivePerPhone: number; depositPercent: number | null } | null;
  staff: { userId: string; username: string; role: string; profile: { displayName: string; bookable: boolean; hours: WeeklyHours; position: number } | null }[];
  services: { id: string; name: string; bufferMinutes: number; active: boolean; position: number }[];
  offers: { barberId: string; serviceId: string; price: string; priceCents: number; durationMinutes: number; active: boolean }[];
  timeOff: { id: string; barberId: string; barber: string; from: string; to: string }[];
};

/** Bookings of the next days (Jp, 17/12/2026: a booking for tomorrow must show in the panel too). */
export type UpcomingDay = { date: string; label: string; bookings: DayBooking[] };
export type AgendaPanel = { role: "owner" | "barber"; today: string; bookings: DayBooking[]; upcoming: UpcomingDay[]; queues: BarberQueue[]; setup: OwnerSetup | null };

const UPCOMING_DAYS = 7;
const ACTIVE_AHEAD = new Set(["booked", "pending_payment", "arrived"]);
const DAY_LABEL = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "long", day: "numeric", month: "long" });


/**
 * Today's work for the panel: the owner sees every barber, a barber sees only
 * their own bookings and queue. Phones are masked; the owner also gets the
 * agenda configuration. Reads only; every write goes through staff-ops/setup.
 */
export async function loadAgendaPanel(session: AuthSession, now: Date): Promise<AgendaPanel> {
  const db = tenantDb(session.shopId);
  const owner = session.role === "owner";
  const today = localDateOf(now);
  const [barbers, services, dayRows, openRows] = await Promise.all([
    db.agenda.listBarbers(),
    db.agenda.listServices(),
    db.booking.listBetween(zonedInstant(today, 0), zonedInstant(addDays(today, 1 + UPCOMING_DAYS), 0)),
    db.booking.openQueue(owner ? undefined : session.userId),
  ]);
  const barberName = (id: string) => barbers.find((b) => b.userId === id)?.displayName ?? "—";
  const tolerance = (id: string) => barbers.find((b) => b.userId === id)?.toleranceMinutes ?? DEFAULT_TOLERANCE_MINUTES;
  const serviceName = (id: string | null) => services.find((s) => s.id === id)?.name ?? "—";

  const all: (DayBooking & { date: string })[] = dayRows
    .filter((r) => owner || r.booking.barberUserId === session.userId)
    .filter((r) => isBookingState(r.booking.state))
    .map(({ booking, customerName, customerPhone }) => ({
      date: localDateOf(booking.startsAt),
      id: booking.id,
      time: formatLocalTime(booking.startsAt),
      customer: customerName ?? "Cliente anônimo",
      phone: customerPhone ? maskBrPhone(customerPhone) : "",
      service: serviceName(booking.serviceId),
      barber: barberName(booking.barberUserId),
      barberId: booking.barberUserId,
      state: booking.state,
      stateLabel: isBookingState(booking.state) ? BOOKING_STATE_LABEL[booking.state] : booking.state,
      deposit: booking.depositCents !== null ? formatBrl(booking.depositCents) : null,
      noShowAllowed: now.getTime() >= booking.startsAt.getTime() + tolerance(booking.barberUserId) * 60_000,
      toleranceMinutes: tolerance(booking.barberUserId),
      absentFrom: formatLocalTime(new Date(booking.startsAt.getTime() + tolerance(booking.barberUserId) * 60_000)),
      note: booking.note,
      forgivable: booking.state === "no_show" || (booking.state === "cancelled" && booking.cancelledBy === "customer"),
    }));

  const byBarber = new Map<string, QueueRow[]>();
  for (const { item, customerName } of openRows) {
    const row: QueueRow = {
      id: item.id,
      barberId: item.barberUserId,
      barber: barberName(item.barberUserId),
      customer: customerName ?? (item.source === "walk_in" ? "Cliente sem cadastro" : "Cliente anônimo"),
      durationMinutes: item.durationMinutes,
      state: item.state === "in_service" ? "in_service" : "waiting",
      source: item.source,
      startedAt: item.startedAt ? formatLocalTime(item.startedAt) : null,
    };
    byBarber.set(item.barberUserId, [...(byBarber.get(item.barberUserId) ?? []), row]);
  }
  const visible = barbers.filter((b) => b.active && (owner || b.userId === session.userId));
  const queues: BarberQueue[] = visible.map((b) => {
    const items = byBarber.get(b.userId) ?? [];
    const wait: WaitItem[] = openRows
      .filter((r) => r.item.barberUserId === b.userId)
      .map((r) => ({ id: r.item.id, state: r.item.state === "in_service" ? "in_service" : "waiting", durationMinutes: r.item.durationMinutes, startedAt: r.item.startedAt, position: r.item.position }));
    return { barberId: b.userId, barber: b.displayName, waitMinutes: waitForNewArrival(wait, now), items };
  });

  const bookings: DayBooking[] = all.filter((b) => b.date === today);
  const upcoming: UpcomingDay[] = [];
  for (const b of all.filter((x) => x.date !== today && ACTIVE_AHEAD.has(x.state))) {
    const day = upcoming.find((d) => d.date === b.date);
    if (day) day.bookings.push(b);
    else upcoming.push({ date: b.date, label: DAY_LABEL.format(new Date(`${b.date}T12:00:00-03:00`)), bookings: [b] });
  }

  return { role: owner ? "owner" : "barber", today, bookings, upcoming, queues, setup: owner ? await loadOwnerSetup(session, now, barbers, services) : null };
}

async function loadOwnerSetup(session: AuthSession, now: Date, barbers: Awaited<ReturnType<ReturnType<typeof tenantDb>["agenda"]["listBarbers"]>>, services: Awaited<ReturnType<ReturnType<typeof tenantDb>["agenda"]["listServices"]>>): Promise<OwnerSetup> {
  const db = tenantDb(session.shopId);
  const today = localDateOf(now);
  const [stored, offers, timeOff, staff] = await Promise.all([
    db.agenda.getSettings(),
    db.agenda.listOffers(),
    db.agenda.listTimeOff(zonedInstant(today, 0), zonedInstant(addDays(today, 366), 0)),
    listStaff(session),
  ]);
  const config = resolveAgendaConfig(stored?.config);
  const policy = stored?.paymentPolicy ? parsePaymentPolicy(stored.paymentPolicy) : null;
  return {
    settings: config ? { ...config, depositPercent: policy?.depositPercent ?? null } : null,
    staff: (staff.ok ? staff.data : [])
      .filter((m) => m.active)
      .map((m) => {
        const profile = barbers.find((b) => b.userId === m.id);
        return {
          userId: m.id,
          username: m.username,
          role: m.role,
          profile: profile ? { displayName: profile.displayName, bookable: profile.bookable, hours: resolveBarberHours(profile.hours), position: profile.position } : null,
        };
      }),
    services,
    offers: offers.map((o) => ({ barberId: o.barberUserId, serviceId: o.serviceId, price: formatBrl(o.priceCents), priceCents: o.priceCents, durationMinutes: o.durationMinutes, active: o.active })),
    timeOff: timeOff.map((t) => ({
      id: t.id,
      barberId: t.barberUserId,
      barber: barbers.find((b) => b.userId === t.barberUserId)?.displayName ?? "—",
      from: localDateOf(t.startsAt),
      to: localDateOf(new Date(t.endsAt.getTime() - 1)),
    })),
  };
}
