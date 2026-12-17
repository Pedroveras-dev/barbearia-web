/**
 * Calendar helpers in the shop's time zone (pure, Intl only; the device time
 * zone is never involved). Persisted instants are UTC; a "local date" is a
 * "YYYY-MM-DD" string of the shop's calendar.
 */
export const AGENDA_TIME_ZONE = "America/Fortaleza";
export type LocalDate = string;

const LOCAL_DATE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const formatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function partsAt(at: Date, timeZone: string): Parts {
  const p = Object.fromEntries(partsFormatter(timeZone).formatToParts(at).map((x) => [x.type, x.value]));
  return { year: +p.year!, month: +p.month!, day: +p.day!, hour: +p.hour!, minute: +p.minute!, second: +p.second! };
}

/** Valid calendar date (rejects 2026-02-30). */
export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== "string") return false;
  const m = LOCAL_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

/** Local calendar date of an instant. */
export function localDateOf(at: Date, timeZone = AGENDA_TIME_ZONE): LocalDate {
  const p = partsAt(at, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Minutes since local midnight of an instant. */
export function localMinutesOf(at: Date, timeZone = AGENDA_TIME_ZONE): number {
  const p = partsAt(at, timeZone);
  return p.hour * 60 + p.minute;
}

/** Weekday (0 = Sunday) of a local date. */
export function weekdayIndex(date: LocalDate): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Local date `days` after `date`. */
export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

/**
 * UTC instant of `minutes` after local midnight of `date` (may exceed 1440 for
 * the next day). Resolved with the zone offset at that instant, checked twice
 * so a DST change (none in Fortaleza today) still lands on the right wall time.
 */
export function zonedInstant(date: LocalDate, minutes: number, timeZone = AGENDA_TIME_ZONE): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  const offset = (instant: number) => {
    const p = partsAt(new Date(instant), timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000;
  };
  let instant = wall - offset(wall);
  const corrected = wall - offset(instant);
  if (corrected !== instant) instant = corrected;
  return new Date(instant);
}

/** "14:30" in the shop's zone. */
export function formatLocalTime(at: Date, timeZone = AGENDA_TIME_ZONE): string {
  const p = partsAt(at, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

const longDate = new Intl.DateTimeFormat("pt-BR", { timeZone: AGENDA_TIME_ZONE, weekday: "long", day: "numeric", month: "long" });

/** "sexta-feira, 12 de dezembro" for a local date. */
export function formatLocalDateLong(date: LocalDate): string {
  return longDate.format(zonedInstant(date, 12 * 60));
}

export const minutesBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 60_000;
export const addMinutes = (at: Date, minutes: number) => new Date(at.getTime() + minutes * 60_000);
