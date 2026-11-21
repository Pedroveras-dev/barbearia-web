import { z } from "zod";

/**
 * Weekly opening hours of a shop (pure). Times are wall-clock "HH:MM" in the
 * shop's time zone; an interval opens at its start minute and closes at its
 * end minute. An interval whose end is not after its start crosses midnight
 * and ends on the next day; "24:00" closes exactly at midnight. Holidays and
 * date exceptions are pending (Jp, 21/11/2026): only the weekly schedule exists.
 */
export const SHOP_TIME_ZONE = "America/Fortaleza";
export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type Interval = readonly [string, string];
export type WeeklyHours = Record<Weekday, readonly Interval[]>;
export type QueueSettings = { fullThresholdMinutes: number; hours: WeeklyHours };

/** Same bound as the informed wait (display-state.ts): a threshold above it could never be reached. */
export const MAX_THRESHOLD_MINUTES = 720;
const MAX_INTERVALS_PER_DAY = 4;
const DAY_SECONDS = 24 * 3600;
const START = /^([01]\d|2[0-3]):[0-5]\d$/;
const END = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

const toSeconds = (hhmm: string) => Number(hhmm.slice(0, 2)) * 3600 + Number(hhmm.slice(3, 5)) * 60;

/** [start, end] in seconds from the start of the day; end may exceed 24 h for overnight intervals. */
function span([start, end]: Interval): [number, number] {
  const s = toSeconds(start);
  const e = toSeconds(end);
  return [s, e > s ? e : e + DAY_SECONDS];
}

const intervalSchema = z.tuple([z.string().regex(START), z.string().regex(END)]);
const strictSchema = z
  .object({
    version: z.literal(1),
    fullThresholdMinutes: z.number().int().min(1).max(MAX_THRESHOLD_MINUTES),
    hours: z.object(Object.fromEntries(WEEKDAYS.map((day) => [day, z.array(intervalSchema).max(MAX_INTERVALS_PER_DAY)])) as Record<Weekday, z.ZodArray<typeof intervalSchema>>).strict(),
  })
  .strict();

/** Operator input (technical command): rejected with the list of problems, never repaired. */
export function parseQueueSettingsStrict(raw: unknown): { ok: true; settings: QueueSettings } | { ok: false; issues: string[] } {
  const parsed = strictSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map((i) => i.path.join(".") || i.message) };
  const issues = scheduleIssues(parsed.data.hours);
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, settings: { fullThresholdMinutes: parsed.data.fullThresholdMinutes, hours: parsed.data.hours } };
}

/** Stored settings are re-checked on read; anything invalid means "not configured" (thermometer hidden). */
export function resolveQueueSettings(stored: unknown): QueueSettings | null {
  const parsed = parseQueueSettingsStrict(stored);
  return parsed.ok ? parsed.settings : null;
}

function scheduleIssues(hours: WeeklyHours): string[] {
  const issues: string[] = [];
  WEEKDAYS.forEach((day, index) => {
    const spans = hours[day].map((interval) => ({ interval, span: span(interval) }));
    spans.sort((a, b) => a.span[0] - b.span[0]);
    spans.forEach(({ interval, span: [, e] }, i) => {
      if (toSeconds(interval[0]) === toSeconds(interval[1]) && interval[1] !== "24:00") issues.push(`hours.${day}.${i}: vazio`);
      const next = spans[i + 1];
      if (next && next.span[0] < e) issues.push(`hours.${day}.${i}: sobrepõe ou atravessa a meia-noite antes de outro intervalo`);
      if (e > DAY_SECONDS) {
        const nextDay = hours[WEEKDAYS[(index + 1) % 7] as Weekday].map(span);
        const firstNext = Math.min(...nextDay.map(([start]) => start));
        if (firstNext < e - DAY_SECONDS) issues.push(`hours.${day}.${i}: invade o horário do dia seguinte`);
      }
    });
  });
  return issues;
}

// ---------- time zone helpers (Intl only; no device time zone involved) ----------

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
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

type LocalParts = { year: number; month: number; day: number; seconds: number };
function localParts(at: Date, timeZone: string): LocalParts {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(at).map((p) => [p.type, p.value]));
  const ms = at.getTime() % 1000;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    seconds: Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second) + (ms < 0 ? ms + 1000 : ms) / 1000,
  };
}

/** Weekday index (0 = Sunday) of a local calendar date. */
const weekdayOf = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).getUTCDay();

/** UTC instant of a local wall time; `dayOffset` days after the given local date. */
function localToUtc(base: LocalParts, dayOffset: number, seconds: number, timeZone: string): Date {
  const guess = Date.UTC(base.year, base.month - 1, base.day + dayOffset) + seconds * 1000;
  const offsetAt = (instant: number) => {
    const p = localParts(new Date(instant), timeZone);
    return Date.UTC(p.year, p.month - 1, p.day) + Math.floor(p.seconds) * 1000 - Math.floor(instant / 1000) * 1000;
  };
  let instant = guess - offsetAt(guess);
  const corrected = guess - offsetAt(instant);
  if (corrected !== instant) instant = corrected;
  return new Date(instant);
}

// ---------- evaluation ----------

export function isOpenAt(hours: WeeklyHours, at: Date, timeZone = SHOP_TIME_ZONE): boolean {
  const now = localParts(at, timeZone);
  const today = weekdayOf(now.year, now.month, now.day);
  const todays = hours[WEEKDAYS[today] as Weekday].map(span);
  if (todays.some(([s, e]) => now.seconds >= s && now.seconds < e)) return true;
  const yesterdays = hours[WEEKDAYS[(today + 6) % 7] as Weekday].map(span);
  return yesterdays.some(([, e]) => e > DAY_SECONDS && now.seconds < e - DAY_SECONDS);
}

/** Next instant (strictly after `at`) when the shop opens or closes; null if that never happens. */
export function nextScheduleChange(hours: WeeklyHours, at: Date, timeZone = SHOP_TIME_ZONE): Date | null {
  const base = localParts(at, timeZone);
  const today = weekdayOf(base.year, base.month, base.day);
  const candidates: number[] = [];
  for (let offset = -1; offset <= 8; offset += 1) {
    const day = WEEKDAYS[(((today + offset) % 7) + 7) % 7] as Weekday;
    for (const [s, e] of hours[day].map(span)) {
      for (const seconds of [s, e]) {
        const instant = localToUtc(base, offset, seconds, timeZone).getTime();
        if (instant > at.getTime()) candidates.push(instant);
      }
    }
  }
  const current = isOpenAt(hours, at, timeZone);
  for (const instant of [...new Set(candidates)].sort((a, b) => a - b)) {
    if (isOpenAt(hours, new Date(instant), timeZone) !== current) return new Date(instant);
  }
  return null;
}
