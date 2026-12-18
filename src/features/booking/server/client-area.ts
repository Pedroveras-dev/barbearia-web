import "server-only";

import { addDays, formatLocalTime, localDateOf, zonedInstant } from "@/server/agenda/time";
import { findBookingByToken } from "@/server/booking/customer";
import { hashManageToken } from "@/server/booking/create";
import type { CustomerSession } from "@/server/customer-auth/accounts";
import { tenantDb } from "@/server/db/tenant";
import type { Booking } from "@/server/db/schema-agenda";
import { publicRead } from "@/server/protection/public-reads";
import type { HostShop } from "@/server/tenant/resolve";

import { loadNames, toManagedView, type ManagedBooking } from "./public";

/** One booked time as the public sees it: no names, no phones (Jp, 17/12/2026). */
export type LineRow = { day: string; time: string; barber: string; state: "booked" | "arrived" | "in_service"; mine: boolean };
export type TodayLine = { rows: LineRow[]; walkIns: number };
/** `href`: the private link page, or "Minhas reservas" for a booking of the account. */
export type MyBooking = { id: string; href: string; date: string; view: ManagedBooking; ahead: number | null };
export type ClientArea = { line: TodayLine | null; mine: MyBooking[]; missing: string[]; signedIn: boolean };

const LINE_STATES = new Set(["booked", "arrived", "in_service"]);
const AHEAD_DAYS = 7;
export const MAX_TOKENS = 10;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "long", day: "numeric", month: "long" });
const dayLabel = (date: string, today: string) => (date === today ? "Hoje" : date === addDays(today, 1) ? "Amanhã" : DAY.format(new Date(`${date}T12:00:00-03:00`)));

/**
 * What a customer sees: the booked times of the next days of the shop of the
 * Host (times and state only), and their own bookings: the signed-in
 * account's and those whose private links this device keeps.
 */
export async function loadClientArea(shop: HostShop, tokens: string[], customer: CustomerSession | null, now: Date): Promise<ClientArea> {
  const valid = [...new Set(tokens.filter((t) => TOKEN.test(t)))].slice(0, MAX_TOKENS);
  const today = localDateOf(now);

  const own: { booking: Booking; href: string }[] = [];
  const missing: string[] = [];
  if (customer) {
    for (const booking of await tenantDb(shop.id).booking.listForCustomer(customer.customerId, customer.accountCreatedAt, zonedInstant(today, 0))) own.push({ booking, href: "/minhas-reservas" });
  }
  for (const token of valid) {
    const booking = await findBookingByToken(shop.id, token).catch(() => undefined);
    if (booking === undefined) continue; // temporary failure: keep the link on the device
    if (!booking) missing.push(token);
    else if (!own.some((o) => o.booking.id === booking.id)) own.push({ booking, href: `/reserva/${token}` });
  }
  const mineIds = new Set(own.map((o) => o.booking.id));
  const mineHashes = new Set(valid.map(hashManageToken));

  let line: TodayLine | null = null;
  let rows: Awaited<ReturnType<ReturnType<typeof tenantDb>["booking"]["listBetween"]>> = [];
  try {
    const [found, open, barbers] = await publicRead(shop.id, (db) => {
      const scoped = tenantDb(shop.id, db);
      return Promise.all([scoped.booking.listBetween(zonedInstant(today, 0), zonedInstant(addDays(today, 1 + AHEAD_DAYS), 0)), scoped.booking.openQueue(), scoped.agenda.listBarbers()]);
    });
    rows = found.filter(({ booking }) => LINE_STATES.has(booking.state) && booking.occupiedUntil > now);
    const barberName = (id: string) => barbers.find((b) => b.userId === id)?.displayName ?? "—";
    line = {
      rows: rows.map(({ booking }) => ({
        day: dayLabel(localDateOf(booking.startsAt), today),
        time: formatLocalTime(booking.startsAt),
        barber: barberName(booking.barberUserId),
        state: booking.state as LineRow["state"],
        mine: mineIds.has(booking.id) || mineHashes.has(booking.manageTokenHash),
      })),
      walkIns: open.filter(({ item }) => item.bookingId === null && item.state === "waiting").length,
    };
  } catch {
    line = null; // the page says it could not load; never an empty agenda
  }

  const names = own.length > 0 ? await loadNames(shop) : { barbers: [], services: [] };
  const mine: MyBooking[] = own
    .map(({ booking, href }) => {
      const date = localDateOf(booking.startsAt);
      const ahead =
        date === today && LINE_STATES.has(booking.state)
          ? rows.filter(({ booking: other }) => localDateOf(other.startsAt) === today && other.barberUserId === booking.barberUserId && other.startsAt < booking.startsAt).length
          : null;
      return { id: booking.id, href, date, view: toManagedView(booking, names), ahead, startsAt: booking.startsAt.getTime() };
    })
    .sort((a, b) => a.startsAt - b.startsAt)
    .map(({ startsAt: _startsAt, ...rest }) => rest);
  return { line, mine, missing, signedIn: customer !== null };
}
