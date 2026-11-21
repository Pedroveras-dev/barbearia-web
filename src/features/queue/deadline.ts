/**
 * Client-side time keeping for the thermometer (pure, no React). Time is
 * anchored to the server clock received with the data; elapsed time is the
 * larger of the monotonic clock (can stop while the device sleeps) and the
 * wall clock difference (can jump, but a wrong absolute date does not matter).
 * Taking the larger one errs on the side of hiding an estimate too early,
 * never of showing an expired one as current.
 */
export type TimeAnchor = { serverNowMs: number; perfAtReceipt: number; dateAtReceipt: number };

export function estimatedServerNow(anchor: TimeAnchor, perfNow: number, dateNow: number): number {
  const elapsed = Math.max(perfNow - anchor.perfAtReceipt, dateNow - anchor.dateAtReceipt, 0);
  return anchor.serverNowMs + elapsed;
}

export function hasPassed(instantMs: number | null, anchor: TimeAnchor, perfNow: number, dateNow: number): boolean {
  return instantMs !== null && estimatedServerNow(anchor, perfNow, dateNow) >= instantMs;
}
