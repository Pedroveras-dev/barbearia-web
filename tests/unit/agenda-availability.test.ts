import { describe, expect, it } from "vitest";

import { availableStarts, isStartAvailable, occupiedRange, type AvailabilityInput } from "@/server/agenda/availability";
import { EMPTY_WEEK, parseBarberHours, resolveAgendaConfig, resolveBarberHours } from "@/server/agenda/policy";
import { formatLocalTime, isLocalDate, localDateOf, zonedInstant } from "@/server/agenda/time";

// 2026-12-14 is a Monday. Fortaleza is UTC−3 (no DST).
const MONDAY = "2026-12-14";
const local = (hhmm: string, date = MONDAY) => zonedInstant(date, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));
const base = (over: Partial<AvailabilityInput> = {}): AvailabilityInput => ({
  date: MONDAY,
  hours: { ...EMPTY_WEEK, mon: [["09:00", "12:00"]] },
  timeOff: [],
  busy: [],
  durationMinutes: 30,
  bufferMinutes: 0,
  stepMinutes: 30,
  leadMinutes: 60,
  now: local("06:00"),
  ...over,
});
const times = (input: AvailabilityInput) => availableStarts(input).map((d) => formatLocalTime(d));

describe("time zone helpers", () => {
  it("maps local wall time in Fortaleza to UTC", () => {
    expect(local("09:00").toISOString()).toBe("2026-12-14T12:00:00.000Z");
    expect(localDateOf(new Date("2026-12-15T02:30:00Z"))).toBe("2026-12-14");
  });
  it("validates calendar dates", () => {
    expect(isLocalDate("2026-02-28")).toBe(true);
    expect(isLocalDate("2026-02-30")).toBe(false);
    expect(isLocalDate("2026-2-3")).toBe(false);
  });
});

describe("available starts", () => {
  it("offers starts inside the hours where the whole service fits", () => {
    expect(times(base())).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"]);
    expect(times(base({ durationMinutes: 45 }))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("guide 2.2: never offers a start less than 60 min ahead", () => {
    expect(times(base({ now: local("09:01") }))).toEqual(["10:30", "11:00", "11:30"]);
    // exactly 60 min ahead is offered
    expect(times(base({ now: local("09:00") }))).toEqual(["10:00", "10:30", "11:00", "11:30"]);
  });

  it("Pix lead: now + 30 min hold + 60 min ≤ T", () => {
    expect(times(base({ now: local("09:00"), leadMinutes: 90 }))).toEqual(["10:30", "11:00", "11:30"]);
  });

  it("guide 2.1: a day off removes the whole day", () => {
    const dayOff = { startsAt: local("00:00"), endsAt: local("00:00", "2026-12-15") };
    expect(times(base({ timeOff: [dayOff] }))).toEqual([]);
  });

  it("a busy range blocks overlapping starts, and the margin blocks after the service", () => {
    const busy = [occupiedRange(local("10:00"), 30, 15)]; // 10:00–10:45
    expect(times(base({ busy }))).toEqual(["09:00", "09:30", "11:00", "11:30"]);
    // a new 30 min + 15 margin at 09:30 would occupy until 10:15 → refused
    expect(times(base({ busy, bufferMinutes: 15 }))).toEqual(["09:00", "11:00", "11:30"]);
  });

  it("the margin may run past the end of the hours", () => {
    expect(times(base({ bufferMinutes: 30 })).at(-1)).toBe("11:30");
  });

  it("a weekday without hours offers nothing; bad parameters offer nothing", () => {
    expect(times(base({ date: "2026-12-15" }))).toEqual([]);
    expect(times(base({ durationMinutes: 0 }))).toEqual([]);
    expect(times(base({ stepMinutes: 0 }))).toEqual([]);
  });

  it("re-checks a start chosen in the browser", () => {
    expect(isStartAvailable(base(), local("09:30"))).toBe(true);
    expect(isStartAvailable(base(), local("09:15"))).toBe(false);
    expect(isStartAvailable(base(), local("08:30"))).toBe(false);
  });
});

describe("barber hours and agenda config", () => {
  it("accepts valid hours and refuses overlaps, inverted or extra keys", () => {
    expect(parseBarberHours({ ...EMPTY_WEEK, mon: [["09:00", "12:00"], ["13:00", "18:00"]] }).ok).toBe(true);
    expect(parseBarberHours({ ...EMPTY_WEEK, mon: [["09:00", "12:00"], ["11:00", "18:00"]] }).ok).toBe(false);
    expect(parseBarberHours({ ...EMPTY_WEEK, mon: [["12:00", "09:00"]] }).ok).toBe(false);
    expect(parseBarberHours({ ...EMPTY_WEEK, holiday: [] }).ok).toBe(false);
    expect(parseBarberHours({ ...EMPTY_WEEK, mon: [["9:00", "12:00"]] }).ok).toBe(false);
  });

  it("invalid stored values never invent hours or limits", () => {
    expect(resolveBarberHours({ mon: "always" })).toEqual(EMPTY_WEEK);
    expect(resolveAgendaConfig(null)).toEqual({ minLeadMinutes: 60, slotStepMinutes: 15, horizonDays: 30, maxActivePerPhone: 2 });
    expect(resolveAgendaConfig({ version: 1, minLeadMinutes: 90, slotStepMinutes: 20, horizonDays: 14, maxActivePerPhone: 1 }).minLeadMinutes).toBe(90);
  });
});
