import "server-only";

import { formatLocalTime, localDateOf, addDays, zonedInstant } from "@/server/agenda/time";
import { hashManageToken } from "@/server/booking/create";
import { publicRead } from "@/server/protection/public-reads";
import { tenantDb } from "@/server/db/tenant";
import type { HostShop } from "@/server/tenant/resolve";

import { loadManagedBooking, type ManagedBooking } from "./public";

/** One line of today's queue as the customer sees it: no names, no phones (Jp, 17/12/2026). */
export type LineRow = { day: string; time: string; barber: string; state: "booked" | "arrived" | "in_service"; mine: boolean };
export type TodayLine = { rows: LineRow[]; walkIns: number };

const AHEAD_DAYS = 7;
const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "long", day: "numeric", month: "long" });
const dayLabel = (date: string, today: string) => (date === today ? "Hoje" : date === addDays(today, 1) ? "Amanhã" : DAY.format(new Date(`${date}T12:00:00-03:00`)));
export type MyBooking = { token: string; date: string; view: ManagedBooking; ahead: number | null };
export type ClientArea = { line: TodayLine | null; mine: MyBooking[]; missing: string[] };

const LINE_STATES = new Set(["booked", "arrived", "in_service"]);
export const MAX_TOKENS = 10;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What a customer without login can see: today's queue of the shop of the
 * Host (times and state only) and the bookings whose private links this
 * device holds. A link proves the booking, as on /reserva/<token>.
 */
export async function loadClientArea(shop: HostShop, tokens: string[], now: Date): Promise<ClientArea> {
  const valid = [...new Set(tokens.filter((t) => TOKEN.test(t)))].slice(0, MAX_TOKENS);
  const mineHashes = new Set(valid.map(hashManageToken));
  const today = localDateOf(now);

  let line: TodayLine | null = null;
  let dayRows: Awaited<ReturnType<ReturnType<typeof tenantDb>["booking"]["listBetween"]>> = [];
  try {
    const [rows, open, barbers] = await publicRead(shop.id, (db) => {
      const scoped = tenantDb(shop.id, db);
      return Promise.all([scoped.booking.listBetween(zonedInstant(today, 0), zonedInstant(addDays(today, 1 + AHEAD_DAYS), 0)), scoped.booking.openQueue(), scoped.agenda.listBarbers()]);
    });
    dayRows = rows;
    const barberName = (id: string) => barbers.find((b) => b.userId === id)?.displayName ?? "—";
    line = {
      rows: rows
        .filter(({ booking }) => LINE_STATES.has(booking.state) && booking.occupiedUntil > now)
        .map(({ booking }) => ({ day: dayLabel(localDateOf(booking.startsAt), today), time: formatLocalTime(booking.startsAt), barber: barberName(booking.barberUserId), state: booking.state as LineRow["state"], mine: mineHashes.has(booking.manageTokenHash) })),
      walkIns: open.filter(({ item }) => item.bookingId === null && item.state === "waiting").length,
    };
  } catch {
    line = null; // the page says it could not load the queue; never an empty queue
  }

  const mine: MyBooking[] = [];
  const missing: string[] = [];
  for (const token of valid) {
    const found = await loadManagedBooking(shop, token).catch(() => undefined);
    if (found === undefined) continue; // temporary failure: keep the link on the device
    if (!found) {
      missing.push(token);
      continue;
    }
    const date = localDateOf(found.booking.startsAt);
    const ahead =
      date === today && LINE_STATES.has(found.booking.state)
        ? dayRows.filter(({ booking }) => LINE_STATES.has(booking.state) && booking.occupiedUntil > now && localDateOf(booking.startsAt) === today && booking.barberUserId === found.booking.barberUserId && booking.startsAt < found.booking.startsAt).length
        : null;
    mine.push({ token, date, view: found.view, ahead });
  }
  mine.sort((a, b) => (a.date === b.date ? a.view.when.localeCompare(b.view.when) : a.date.localeCompare(b.date)));
  return { line, mine, missing };
}
