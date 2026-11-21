import { describe, expect, it } from "vitest";

import { evaluateQueue, isReminderDue, type QueueReport } from "@/server/queue/display-state";
import type { QueueSettings, WeeklyHours } from "@/server/queue/opening-hours";

/** Local wall time in America/Fortaleza (UTC−3). 2026-11-23 is a Monday. */
const local = (iso: string) => new Date(`${iso}-03:00`);
const MIN = 60_000;

const closedWeek: WeeklyHours = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };
const settings: QueueSettings = {
  fullThresholdMinutes: 60,
  hours: { ...closedWeek, mon: [["09:00", "12:00"], ["13:00", "19:00"]] },
};
const NOW = local("2026-11-23T10:00:00");
const report = (minutesAgo: number, fields: Partial<{ waitMinutes: unknown; paused: unknown }> = {}): QueueReport => ({
  waitMinutes: 20,
  paused: false,
  updatedAt: new Date(NOW.getTime() - minutesAgo * MIN),
  ...fields,
});
const evaluate = (r: QueueReport, now = NOW) => evaluateQueue({ settings, report: r, now });

describe("evaluateQueue — six states in the proposed order (A05)", () => {
  it("Fechado wins outside opening hours, even with a valid, paused or stale report", () => {
    const night = local("2026-11-23T20:00:00");
    for (const r of [report(0), report(0, { paused: true }), report(500), null]) {
      const view = evaluate(r ? { ...r, updatedAt: night } : null, night);
      expect(view.state).toBe("closed");
      expect(view).not.toHaveProperty("waitMinutes");
    }
  });

  it("Desatualizado when open and nothing was ever reported", () => {
    expect(evaluate(null)).toMatchObject({ state: "stale", reason: "never" });
  });

  it("Pausa when the valid report is paused; no minutes are shown", () => {
    const view = evaluate(report(10, { paused: true, waitMinutes: 40 }));
    expect(view.state).toBe("paused");
    expect(view).not.toHaveProperty("waitMinutes");
  });

  it("an old pause is Desatualizado, not Pausa (stale is evaluated first)", () => {
    expect(evaluate(report(121, { paused: true })).state).toBe("stale");
  });

  it.each([
    [0, "empty"],
    [1, "normal"],
    [59, "normal"],
    [60, "full"],
    [300, "full"],
  ])("wait %i min with a 60 min threshold → %s", (waitMinutes, state) => {
    expect(evaluate(report(5, { waitMinutes })).state).toBe(state);
  });

  it("only Fila normal and Fila cheia carry minutes, and the informed value is never reduced", () => {
    expect(evaluate(report(45, { waitMinutes: 25 }))).toMatchObject({ state: "normal", waitMinutes: 25 });
    expect(evaluate(report(0, { waitMinutes: 0 }))).not.toHaveProperty("waitMinutes");
  });
});

describe("evaluateQueue — 120 minute validity", () => {
  it.each([
    [119 * MIN + 59_000, "normal"],
    [120 * MIN, "normal"], // exactly 120:00 is still valid
    [120 * MIN + 1, "stale"], // anything after 120:00 is stale
    [120 * MIN + 1_000, "stale"], // the guide's 120 min and 1 s case
  ])("age %i ms → %s", (ageMs, state) => {
    const view = evaluate({ waitMinutes: 20, paused: false, updatedAt: new Date(NOW.getTime() - ageMs) });
    expect(view.state).toBe(state);
    if (state === "stale") {
      expect(view).toMatchObject({ reason: "expired" });
      expect(view).not.toHaveProperty("waitMinutes");
    }
  });

  it("validUntil is updatedAt + 120 min", () => {
    const view = evaluate(report(30));
    expect(view).toMatchObject({ validUntil: new Date(NOW.getTime() + 90 * MIN) });
  });
});

describe("evaluateQueue — invalid or future data never counts as valid", () => {
  it.each([
    ["negative wait", { waitMinutes: -1 }],
    ["fractional wait", { waitMinutes: 1.5 }],
    ["wait above 720", { waitMinutes: 721 }],
    ["wait as text", { waitMinutes: "10" }],
    ["missing wait while open", { waitMinutes: null }],
    ["paused not boolean", { paused: "yes" }],
  ])("%s → Desatualizado (invalid)", (_label, fields) => {
    expect(evaluate(report(5, fields))).toMatchObject({ state: "stale", reason: "invalid" });
  });

  it.each([
    ["invalid date", new Date("x")],
    ["not a date", "2026-11-23T10:00:00Z"],
    ["more than 60 s in the future", new Date(NOW.getTime() + 61_000)],
    ["far future", new Date("2099-01-01T00:00:00Z")],
  ])("%s → Desatualizado (invalid)", (_label, updatedAt) => {
    expect(evaluate({ waitMinutes: 20, paused: false, updatedAt })).toMatchObject({ state: "stale", reason: "invalid" });
  });

  it("a timestamp up to 60 s ahead (clock skew) is valid, and its validity still ends", () => {
    const updatedAt = new Date(NOW.getTime() + 30_000);
    const view = evaluate({ waitMinutes: 20, paused: false, updatedAt });
    expect(view).toMatchObject({ state: "normal", validUntil: new Date(updatedAt.getTime() + 120 * MIN) });
  });

  it("does not modify the report it reads", () => {
    const r = Object.freeze(report(10));
    expect(() => evaluate(r)).not.toThrow();
  });
});

describe("evaluateQueue — changesAt tells the page when the view stops being true", () => {
  it("valid report: the end of validity when it comes before closing", () => {
    expect(evaluate(report(30)).changesAt?.toISOString()).toBe(new Date(NOW.getTime() + 90 * MIN + 1).toISOString());
  });

  it("valid report: the closing time when it comes first (lunch at 12:00)", () => {
    const now = local("2026-11-23T11:00:00");
    const view = evaluate({ waitMinutes: 20, paused: false, updatedAt: now }, now);
    expect(view.changesAt?.toISOString()).toBe(local("2026-11-23T12:00:00").toISOString());
  });

  it("stale while open: the next closing; closed: the next opening", () => {
    expect(evaluate(null).changesAt?.toISOString()).toBe(local("2026-11-23T12:00:00").toISOString());
    expect(evaluate(null, local("2026-11-23T12:30:00")).changesAt?.toISOString()).toBe(local("2026-11-23T13:00:00").toISOString());
  });
});

describe("isReminderDue — 60 minute reminder eligibility (sent by T08, not here)", () => {
  it.each([
    [59 * MIN + 59_000, false],
    [60 * MIN, true],
    [120 * MIN, true],
    [120 * MIN + 1, false], // already stale: the page says Desatualizado
  ])("age %i ms → %s", (ageMs, due) => {
    const r = { waitMinutes: 20, paused: false, updatedAt: new Date(NOW.getTime() - ageMs) };
    expect(isReminderDue({ settings, report: r, now: NOW })).toBe(due);
  });

  it("never while closed", () => {
    const night = local("2026-11-23T20:00:00");
    const old = { waitMinutes: 20, paused: false, updatedAt: new Date(night.getTime() - 70 * MIN) };
    expect(isReminderDue({ settings, report: old, now: night })).toBe(false);
  });
});
