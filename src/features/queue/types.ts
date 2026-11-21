/** Public queue data: the only fields that leave the server (no ids, users, sessions or audit). */
export type PublicQueueState = "closed" | "stale" | "paused" | "empty" | "normal" | "full";

export type PublicQueueView = {
  state: PublicQueueState;
  /** Only for "stale": why there is no current information. */
  reason?: "never" | "expired" | "invalid";
  /** Only for "normal" and "full": the wait informed by the shop, never reduced automatically. */
  waitMinutes?: number;
  /** Instant of the shop's report (ISO, UTC), when known. */
  updatedAt?: string | null;
  /** Instant from which this view is no longer guaranteed (ISO, UTC); the page must revalidate. */
  changesAt: string | null;
};

export type PublicQueue =
  | { status: "unconfigured" }
  | { status: "unavailable" }
  | { status: "ok"; view: PublicQueueView; serverNow: string };
