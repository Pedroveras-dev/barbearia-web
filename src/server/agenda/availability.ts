import { WEEKDAYS, type WeeklyHours, type Weekday } from "@/server/queue/opening-hours";

import { hhmmToMinutes } from "./policy";
import { addMinutes, AGENDA_TIME_ZONE, weekdayIndex, zonedInstant, type LocalDate } from "./time";

/**
 * Free start times of one barber on one local date (pure; guide §2.5
 * `availability`, Fase 2 items 2.1 and 2.2).
 *
 * A booking occupies [start, start + duration + buffer): the buffer is the
 * service margin ("margem por serviço") and blocks the agenda after the
 * service. The service itself must end inside a working interval; the buffer
 * may run past it. A start is offered only when `start >= now + leadMinutes`
 * and it overlaps no time off and no busy range (busy ranges already include
 * the buffer of the bookings that created them).
 */
export type TimeRange = { startsAt: Date; endsAt: Date };
export type AvailabilityInput = {
  date: LocalDate;
  hours: WeeklyHours;
  timeOff: readonly TimeRange[];
  busy: readonly TimeRange[];
  durationMinutes: number;
  bufferMinutes: number;
  stepMinutes: number;
  leadMinutes: number;
  now: Date;
  timeZone?: string;
};

export const overlaps = (a: TimeRange, b: TimeRange) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

export function availableStarts(input: AvailabilityInput): Date[] {
  return dayGrid(input)
    .filter((slot) => slot.free)
    .map((slot) => slot.startsAt);
}

/**
 * Every start of the day's grid from the lead time on, free or taken (Figma
 * C7: taken times are shown crossed out). A start is "taken" when it fits the
 * working hours but overlaps time off or another booking; the grid says only
 * that, never whose booking it is.
 */
export function dayGrid(input: AvailabilityInput): { startsAt: Date; free: boolean }[] {
  const { date, hours, durationMinutes, bufferMinutes, stepMinutes, leadMinutes, now } = input;
  const timeZone = input.timeZone ?? AGENDA_TIME_ZONE;
  if (!(durationMinutes > 0 && bufferMinutes >= 0 && stepMinutes > 0 && leadMinutes >= 0)) return [];
  const earliest = addMinutes(now, leadMinutes);
  const blocked = [...input.timeOff, ...input.busy];
  const day = WEEKDAYS[weekdayIndex(date)] as Weekday;
  const starts: { startsAt: Date; free: boolean }[] = [];

  for (const [from, to] of hours[day]) {
    const open = hhmmToMinutes(from);
    const close = hhmmToMinutes(to);
    for (let minute = open; minute + durationMinutes <= close; minute += stepMinutes) {
      const startsAt = zonedInstant(date, minute, timeZone);
      if (startsAt < earliest) continue;
      const occupied = { startsAt, endsAt: addMinutes(startsAt, durationMinutes + bufferMinutes) };
      starts.push({ startsAt, free: !blocked.some((range) => overlaps(occupied, range)) });
    }
  }
  return starts.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/**
 * Re-check of one requested start at booking time (the server never trusts
 * a start chosen in the browser): it must be one of the offered starts.
 */
export function isStartAvailable(input: AvailabilityInput, startsAt: Date): boolean {
  return availableStarts(input).some((s) => s.getTime() === startsAt.getTime());
}

/** Range a booking occupies in the agenda (service + margin). */
export function occupiedRange(startsAt: Date, durationMinutes: number, bufferMinutes: number): TimeRange {
  return { startsAt, endsAt: addMinutes(startsAt, durationMinutes + bufferMinutes) };
}
