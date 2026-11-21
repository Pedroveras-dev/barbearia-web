import { describe, expect, it } from "vitest";

import { isOpenAt, nextScheduleChange, parseQueueSettingsStrict, type WeeklyHours } from "@/server/queue/opening-hours";

/** Local wall time in America/Fortaleza (UTC−3, no daylight saving). 2026-11-23 is a Monday. */
const local = (iso: string) => new Date(`${iso}-03:00`);

const closedWeek: WeeklyHours = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };
const weekdays = [["09:00", "12:00"], ["13:00", "19:00"]] as const;
const regular: WeeklyHours = {
  ...closedWeek,
  mon: [...weekdays],
  tue: [...weekdays],
  wed: [...weekdays],
  thu: [...weekdays],
  fri: [...weekdays],
  sat: [["09:00", "14:00"]],
};

describe("isOpenAt — weekly hours in America/Fortaleza", () => {
  it.each([
    ["2026-11-23T08:59:59", false],
    ["2026-11-23T09:00:00", true],
    ["2026-11-23T11:59:59", true],
    ["2026-11-23T12:00:00", false],
    ["2026-11-23T13:00:00", true],
    ["2026-11-23T18:59:59", true],
    ["2026-11-23T19:00:00", false],
    ["2026-11-22T10:00:00", false], // Sunday: no intervals
    ["2026-11-28T13:59:59", true], // Saturday
    ["2026-11-28T14:00:00", false],
  ])("%s → open=%s (opens at the start minute, closes at the end minute)", (iso, open) => {
    expect(isOpenAt(regular, local(iso))).toBe(open);
  });

  it("uses the shop's time zone, not UTC: 12:30 UTC is 09:30 in Fortaleza", () => {
    expect(isOpenAt(regular, new Date("2026-11-23T12:30:00Z"))).toBe(true);
  });

  it("an interval that crosses midnight stays open into the next day until its end", () => {
    const late: WeeklyHours = { ...closedWeek, fri: [["18:00", "02:00"]] };
    expect(isOpenAt(late, local("2026-11-27T23:30:00"))).toBe(true);
    expect(isOpenAt(late, local("2026-11-28T01:59:59"))).toBe(true);
    expect(isOpenAt(late, local("2026-11-28T02:00:00"))).toBe(false);
  });

  it("Saturday night continues into Sunday (week wraps around)", () => {
    const late: WeeklyHours = { ...closedWeek, sat: [["20:00", "01:00"]] };
    expect(isOpenAt(late, local("2026-11-29T00:30:00"))).toBe(true);
    expect(isOpenAt(late, local("2026-11-29T01:00:00"))).toBe(false);
  });

  it("24:00 closes exactly at midnight", () => {
    const allDay: WeeklyHours = { ...closedWeek, mon: [["00:00", "24:00"]] };
    expect(isOpenAt(allDay, local("2026-11-23T23:59:59"))).toBe(true);
    expect(isOpenAt(allDay, local("2026-11-24T00:00:00"))).toBe(false);
  });
});

describe("nextScheduleChange — next instant the shop opens or closes", () => {
  it.each([
    ["2026-11-23T10:00:00", "2026-11-23T12:00:00"], // closes for lunch
    ["2026-11-23T12:30:00", "2026-11-23T13:00:00"], // reopens after lunch
    ["2026-11-27T19:00:00", "2026-11-28T09:00:00"], // Friday night → Saturday morning
    ["2026-11-28T15:00:00", "2026-11-30T09:00:00"], // skips the closed Sunday
  ])("from %s → %s", (from, expected) => {
    expect(nextScheduleChange(regular, local(from))?.toISOString()).toBe(local(expected).toISOString());
  });

  it("ignores a boundary between adjacent intervals (no real change)", () => {
    const adjacent: WeeklyHours = { ...closedWeek, mon: [["09:00", "12:00"], ["12:00", "15:00"]] };
    expect(nextScheduleChange(adjacent, local("2026-11-23T10:00:00"))?.toISOString()).toBe(local("2026-11-23T15:00:00").toISOString());
  });

  it("returns null when nothing ever changes (always closed or always open)", () => {
    const always = Object.fromEntries(Object.keys(closedWeek).map((d) => [d, [["00:00", "24:00"]]])) as unknown as WeeklyHours;
    expect(nextScheduleChange(closedWeek, local("2026-11-23T10:00:00"))).toBeNull();
    expect(nextScheduleChange(always, local("2026-11-23T10:00:00"))).toBeNull();
  });
});

describe("parseQueueSettingsStrict — operator input is rejected, never repaired", () => {
  const valid = { version: 1, fullThresholdMinutes: 60, hours: regular };

  it("accepts a complete weekly schedule and a threshold", () => {
    const parsed = parseQueueSettingsStrict(valid);
    expect(parsed.ok).toBe(true);
  });

  it.each([
    ["missing day", { ...valid, hours: { ...regular, sun: undefined } }],
    ["bad time format", { ...valid, hours: { ...regular, mon: [["9:00", "12:00"]] } }],
    ["hour out of range", { ...valid, hours: { ...regular, mon: [["09:00", "25:00"]] } }],
    ["24:00 as a start", { ...valid, hours: { ...regular, mon: [["24:00", "02:00"]] } }],
    ["empty interval", { ...valid, hours: { ...regular, mon: [["09:00", "09:00"]] } }],
    ["overlapping intervals", { ...valid, hours: { ...regular, mon: [["09:00", "12:00"], ["11:00", "15:00"]] } }],
    ["overnight not last", { ...valid, hours: { ...regular, mon: [["20:00", "02:00"], ["21:00", "22:00"]] } }],
    ["overnight overlaps next day", { ...valid, hours: { ...regular, mon: [["20:00", "10:00"]] } }],
    ["too many intervals", { ...valid, hours: { ...regular, mon: [["01:00", "02:00"], ["03:00", "04:00"], ["05:00", "06:00"], ["07:00", "08:00"], ["09:00", "10:00"]] } }],
    ["zero threshold", { ...valid, fullThresholdMinutes: 0 }],
    ["fractional threshold", { ...valid, fullThresholdMinutes: 30.5 }],
    ["threshold above the maximum wait", { ...valid, fullThresholdMinutes: 721 }],
    ["unknown key", { ...valid, extra: true }],
    ["unknown version", { ...valid, version: 2 }],
  ])("rejects %s", (_label, raw) => {
    expect(parseQueueSettingsStrict(raw).ok).toBe(false);
  });
});
