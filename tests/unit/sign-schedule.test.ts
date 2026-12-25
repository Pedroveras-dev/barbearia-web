import { describe, expect, it } from "vitest";

import type { WeeklyHours } from "@/server/queue/opening-hours";
import { signSchedule, slotWords } from "@/server/queue/sign-schedule";

// Figma demo hours: Mon–Fri 09:00–12:00 and 14:00–20:00, Sat 08:00–14:00, Sun closed.
const week: [string, string][] = [["09:00", "12:00"], ["14:00", "20:00"]];
const HOURS: WeeklyHours = { sun: [], mon: week, tue: week, wed: week, thu: week, fri: week, sat: [["08:00", "14:00"]] };
const at = (iso: string) => new Date(`${iso}-03:00`);

describe("signSchedule (letreiro, pure)", () => {
  it("open: says when it closes next", () => {
    expect(signSchedule(HOURS, at("2026-12-15T15:20:00"))).toEqual({ open: true, closesAt: "20:00" });
    expect(signSchedule(HOURS, at("2026-12-15T10:00:00"))).toEqual({ open: true, closesAt: "12:00" });
  });
  it("closed: says when it opens again, in words relative to today", () => {
    expect(signSchedule(HOURS, at("2026-12-15T21:00:00"))).toEqual({ open: false, opensAt: { day: "amanhã", time: "09:00" } });
    expect(signSchedule(HOURS, at("2026-12-15T12:30:00"))).toEqual({ open: false, opensAt: { day: "hoje", time: "14:00" } });
    expect(signSchedule(HOURS, at("2026-12-19T15:00:00"))).toEqual({ open: false, opensAt: { day: "segunda", time: "09:00" } });
  });
  it("never opens: no time is invented", () => {
    const closed: WeeklyHours = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };
    expect(signSchedule(closed, at("2026-12-15T15:00:00"))).toEqual({ open: false, opensAt: null });
  });
  it("slot words: hoje / amanhã / short weekday", () => {
    const now = at("2026-12-15T15:00:00");
    expect(slotWords(at("2026-12-15T15:20:00"), now)).toBe("hoje, 15:20");
    expect(slotWords(at("2026-12-16T09:00:00"), now)).toBe("amanhã, 09:00");
    expect(slotWords(at("2026-12-19T08:00:00"), now)).toBe("sáb., 08:00");
  });
});
