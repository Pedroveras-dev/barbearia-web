/** Pure session expiry rules; `now` comes from the server clock. */
export type SessionLimits = { absoluteMinutes: number; idleMinutes: number };

export type SessionFacts = {
  createdAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
  userActive: boolean;
};

export type SessionState = "valid" | "revoked" | "expired" | "idle_expired";

const MINUTE = 60_000;

/**
 * Boundaries are inclusive for expiry: at exactly `absoluteMinutes` since login
 * or `idleMinutes` since the last activity the session is no longer valid.
 * A last activity in the future (clock skew) never extends the session.
 */
export function evaluateSession(session: SessionFacts, now: Date, limits: SessionLimits): SessionState {
  if (session.revokedAt || !session.userActive) return "revoked";
  const nowMs = now.getTime();
  if (nowMs >= session.createdAt.getTime() + limits.absoluteMinutes * MINUTE) return "expired";
  const lastSeen = Math.min(session.lastSeenAt.getTime(), nowMs);
  if (nowMs >= lastSeen + limits.idleMinutes * MINUTE) return "idle_expired";
  return "valid";
}
