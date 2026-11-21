import { isOpenAt, MAX_THRESHOLD_MINUTES, nextScheduleChange, type QueueSettings } from "./opening-hours";

/**
 * Public queue thermometer (pure; `now` is always a parameter). Order of
 * evaluation, first match wins — proposal A05 by Jp (17/11/2026), to be
 * validated with the pilot shop; the six states and the 120/60 min values
 * come from the guide:
 *   1. closed  — outside the shop's opening hours
 *   2. stale   — open, but no valid report or older than 120 min
 *   3. paused  — valid report with the pause on
 *   4. empty   — informed wait = 0
 *   5. full    — informed wait ≥ the shop's threshold
 *   6. normal  — 0 < informed wait < threshold
 * In Phase 1 the wait is what the shop informed; it is shown as informed and
 * never decremented with time (automatic estimates are Phase 2).
 */
export const QUEUE_VALIDITY_MS = 120 * 60_000;
export const REMINDER_AFTER_MS = 60 * 60_000;
/** Reports up to this far ahead of the server clock are accepted (clock skew); beyond it they are invalid. */
export const FUTURE_TOLERANCE_MS = 60_000;
export const MAX_WAIT_MINUTES = MAX_THRESHOLD_MINUTES;

/** Raw stored report (written by T08). Values are untrusted and validated here. */
export type QueueReport = { waitMinutes: unknown; paused: unknown; updatedAt: unknown } | null;

type Timed = { changesAt: Date | null };
type Reported = Timed & { updatedAt: Date; validUntil: Date };
export type QueueView =
  | ({ state: "closed" } & Timed)
  | ({ state: "stale"; reason: "never" | "expired" | "invalid"; updatedAt: Date | null } & Timed)
  | ({ state: "paused" | "empty" } & Reported)
  | ({ state: "normal" | "full"; waitMinutes: number } & Reported);
export type QueueState = QueueView["state"];

type ValidReport = { waitMinutes: number | null; paused: boolean; updatedAt: Date };

function validReport(report: QueueReport, now: Date): ValidReport | "invalid" | null {
  if (report === null) return null;
  const { waitMinutes, paused, updatedAt } = report;
  if (!(updatedAt instanceof Date) || Number.isNaN(updatedAt.getTime())) return "invalid";
  if (updatedAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) return "invalid";
  if (typeof paused !== "boolean") return "invalid";
  if (paused) return { waitMinutes: null, paused, updatedAt };
  if (typeof waitMinutes !== "number" || !Number.isInteger(waitMinutes) || waitMinutes < 0 || waitMinutes > MAX_WAIT_MINUTES) return "invalid";
  return { waitMinutes, paused, updatedAt };
}

/** Inclusive: valid through exactly updatedAt + 120 min; stale from the next millisecond on. */
const isFresh = (updatedAt: Date, now: Date) => now.getTime() - updatedAt.getTime() <= QUEUE_VALIDITY_MS;

function earliest(...dates: Array<Date | null>): Date | null {
  const times = dates.filter((d): d is Date => d !== null).map((d) => d.getTime());
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

export function evaluateQueue(input: { settings: QueueSettings; report: QueueReport; now: Date }): QueueView {
  const { settings, now } = input;
  const scheduleChange = nextScheduleChange(settings.hours, now);
  if (!isOpenAt(settings.hours, now)) return { state: "closed", changesAt: scheduleChange };

  const report = validReport(input.report, now);
  if (report === null) return { state: "stale", reason: "never", updatedAt: null, changesAt: scheduleChange };
  if (report === "invalid") return { state: "stale", reason: "invalid", updatedAt: null, changesAt: scheduleChange };
  if (!isFresh(report.updatedAt, now)) {
    return { state: "stale", reason: "expired", updatedAt: report.updatedAt, changesAt: scheduleChange };
  }

  const validUntil = new Date(report.updatedAt.getTime() + QUEUE_VALIDITY_MS);
  const reported = { updatedAt: report.updatedAt, validUntil, changesAt: earliest(new Date(validUntil.getTime() + 1), scheduleChange) };
  if (report.paused || report.waitMinutes === null) return { state: "paused", ...reported };
  if (report.waitMinutes === 0) return { state: "empty", ...reported };
  const state = report.waitMinutes >= settings.fullThresholdMinutes ? "full" : "normal";
  return { state, waitMinutes: report.waitMinutes, ...reported };
}

/** Reminder eligibility at 60 min (the reminder itself belongs to T08; nothing is sent here). */
export function isReminderDue(input: { settings: QueueSettings; report: QueueReport; now: Date }): boolean {
  const view = evaluateQueue(input);
  if (!("validUntil" in view)) return false;
  return input.now.getTime() - view.updatedAt.getTime() >= REMINDER_AFTER_MS;
}
