import { describe, expect, it } from "vitest";

import { evaluateSession } from "@/server/auth/session-rules";

const MIN = 60_000;
const limits = { absoluteMinutes: 480, idleMinutes: 60 };
const createdAt = new Date("2026-11-17T12:00:00Z");
const at = (minutes: number) => new Date(createdAt.getTime() + minutes * MIN);
const base = { createdAt, lastSeenAt: createdAt, revokedAt: null, userActive: true };

describe("evaluateSession (server-side expiry)", () => {
  it("is valid right after login", () => {
    expect(evaluateSession(base, at(0), limits)).toBe("valid");
  });

  it("expires by inactivity at exactly 60 min since the last activity", () => {
    expect(evaluateSession(base, at(59.99), limits)).toBe("valid");
    expect(evaluateSession(base, at(60), limits)).toBe("idle_expired");
  });

  it("activity extends the idle window but never the 8 h absolute limit", () => {
    const active = { ...base, lastSeenAt: at(479) };
    expect(evaluateSession(active, at(479.99), limits)).toBe("valid");
    expect(evaluateSession(active, at(480), limits)).toBe("expired");
  });

  it("is revoked when revokedAt is set or the user was deactivated", () => {
    expect(evaluateSession({ ...base, revokedAt: at(1) }, at(2), limits)).toBe("revoked");
    expect(evaluateSession({ ...base, userActive: false }, at(2), limits)).toBe("revoked");
  });

  it("treats a last activity in the future (clock skew) as no extension beyond now", () => {
    expect(evaluateSession({ ...base, lastSeenAt: at(600) }, at(10), limits)).toBe("valid");
    expect(evaluateSession({ ...base, lastSeenAt: at(600) }, at(480), limits)).toBe("expired");
  });
});
