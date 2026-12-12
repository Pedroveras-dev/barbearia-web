import { describe, expect, it } from "vitest";

import { addDays, type LicensePayload } from "@/server/license/contract";
import { evaluateLicense, type LicenseCheck } from "@/server/license/policy";

const ISSUED_AT = new Date("2026-01-01T12:00:00.000Z");
const VALID_UNTIL = new Date(addDays(ISSUED_AT, 30)); // 2026-01-31T12:00:00.000Z
const GRACE_END = new Date(VALID_UNTIL.getTime() + 15 * 86_400_000); // 2026-02-15T12:00:00.000Z

const payload: LicensePayload = {
  v: 1,
  licenseId: "6f1a1f9e-6a2b-4c3d-8e4f-5a6b7c8d9e0f",
  shopSlug: "barbearia-do-ze",
  plan: "base",
  issuedAt: ISSUED_AT.toISOString(),
  validUntil: VALID_UNTIL.toISOString(),
  graceDays: 15,
};

const verified: LicenseCheck = { kind: "verified", payload };

describe("licence policy", () => {
  it("is active inside the paid period and reports the days left", () => {
    const result = evaluateLicense(verified, { now: new Date("2026-01-10T12:00:00.000Z") });
    expect(result).toMatchObject({ state: "active", canWrite: true, reason: "ok", daysUntilExpiry: 21 });
  });

  it("keeps writing during the tolerance, then turns read-only", () => {
    expect(evaluateLicense(verified, { now: VALID_UNTIL }).state).toBe("active");
    expect(evaluateLicense(verified, { now: new Date(VALID_UNTIL.getTime() + 1) })).toMatchObject({
      state: "grace",
      canWrite: true,
      daysUntilExpiry: 0,
      graceDaysRemaining: 15,
    });
    expect(evaluateLicense(verified, { now: GRACE_END }).state).toBe("grace");
    expect(evaluateLicense(verified, { now: new Date(GRACE_END.getTime() + 1) })).toMatchObject({
      state: "expired",
      canWrite: false,
      reason: "expired",
    });
  });

  it("refuses a licence of another shop", () => {
    expect(evaluateLicense(verified, { now: ISSUED_AT, expectedShopSlug: "outra-barbearia" })).toMatchObject({
      state: "invalid",
      canWrite: false,
      reason: "shop_mismatch",
    });
  });

  it("checks the optional shop id as well", () => {
    const withId: LicenseCheck = { kind: "verified", payload: { ...payload, shopId: "11111111-1111-4111-8111-111111111111" } };
    expect(evaluateLicense(withId, { now: ISSUED_AT, expectedShopId: "22222222-2222-4222-8222-222222222222" })).toMatchObject({
      state: "invalid",
      reason: "shop_id_mismatch",
    });
    expect(evaluateLicense(withId, { now: ISSUED_AT, expectedShopId: "11111111-1111-4111-8111-111111111111" }).state).toBe("active");
  });

  it("rejects a licence issued in the future beyond the tolerance", () => {
    expect(evaluateLicense(verified, { now: new Date(ISSUED_AT.getTime() - 10 * 60_000) })).toMatchObject({
      state: "invalid",
      reason: "not_yet_valid",
    });
    // Small NTP/clock differences are accepted.
    expect(evaluateLicense(verified, { now: new Date(ISSUED_AT.getTime() - 60_000) }).state).toBe("active");
  });

  it("turns read-only when the clock moved backwards past the tolerance", () => {
    const now = new Date("2026-01-10T12:00:00.000Z");
    expect(evaluateLicense(verified, { now, lastSeenAt: new Date(now.getTime() + 60 * 60_000) })).toMatchObject({
      state: "clock_tamper",
      canWrite: false,
      reason: "clock_rollback",
    });
    expect(evaluateLicense(verified, { now, lastSeenAt: new Date(now.getTime() + 60_000) }).state).toBe("active");
  });

  it("explains the missing/unconfigured/invalid cases without throwing", () => {
    expect(evaluateLicense({ kind: "unconfigured" }, { now: ISSUED_AT })).toMatchObject({
      state: "unconfigured",
      reason: "public_key_missing",
      canWrite: false,
    });
    expect(evaluateLicense({ kind: "missing" }, { now: ISSUED_AT })).toMatchObject({ state: "unlicensed", reason: "token_missing" });
    expect(evaluateLicense({ kind: "invalid", code: "signature" }, { now: ISSUED_AT })).toMatchObject({
      state: "invalid",
      reason: "signature",
      canWrite: false,
    });
  });
});
