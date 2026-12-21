import type { QueueReport } from "./display-state";

/**
 * The report that decides the public state (D-J18): a pause typed in the panel
 * keeps deciding; otherwise the wait calculated from the unified queue is a
 * report made now. One rule for the site and the panel, so both show the same.
 */
export function withCalculatedWait(manual: QueueReport, calculated: number | null, now: Date): QueueReport {
  if (!usesCalculatedWait(manual, calculated)) return manual;
  return { waitMinutes: calculated, paused: false, updatedAt: now };
}

export function usesCalculatedWait(manual: QueueReport, calculated: number | null): calculated is number {
  return calculated !== null && manual?.paused !== true;
}
