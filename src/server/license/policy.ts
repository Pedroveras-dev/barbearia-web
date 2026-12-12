import type { LicensePayload } from "./contract";

/** Result of reading and verifying the installed token, before looking at the clock. */
export type LicenseCheck =
  | { kind: "unconfigured" }
  | { kind: "missing" }
  | { kind: "invalid"; code: "format" | "payload" | "signature" | string }
  | { kind: "verified"; payload: LicensePayload };

export type LicenseState = "active" | "grace" | "expired" | "unlicensed" | "invalid" | "unconfigured" | "clock_tamper";

export type LicenseReason =
  | "ok"
  | "public_key_missing"
  | "token_missing"
  | "format"
  | "payload"
  | "signature"
  | "shop_mismatch"
  | "shop_id_mismatch"
  | "not_yet_valid"
  | "expired"
  | "clock_rollback";

export type LicenseEvaluation = {
  state: LicenseState;
  /** Writes (cashier, queue, agenda) are allowed only while active or in grace. */
  canWrite: boolean;
  reason: LicenseReason;
  checkedAt: string;
  licenseId?: string;
  plan?: "base";
  shopSlug?: string;
  validUntil?: string;
  graceUntil?: string;
  /** Whole days until `validUntil` (0 when it has passed). */
  daysUntilExpiry?: number;
  /** Whole days of tolerance left (0 when there is none). */
  graceDaysRemaining?: number;
};

export type EvaluateLicenseOptions = {
  now: Date;
  /** Newest instant this installation has ever seen (persisted). */
  lastSeenAt?: Date | null;
  expectedShopSlug?: string | null;
  expectedShopId?: string | null;
  /** A backwards jump larger than this is treated as clock tampering. Default: 5 minutes. */
  rollbackToleranceMs?: number;
};

const DAY_MS = 86_400_000;
const DEFAULT_ROLLBACK_TOLERANCE_MS = 5 * 60_000;

function daysBetween(from: number, to: number): number {
  return Math.max(0, Math.ceil((to - from) / DAY_MS));
}

/**
 * Pure state machine. It never reads files or the real clock: callers pass the
 * verified payload and the current instant, which keeps every boundary testable.
 * Order matters — a licence used with a rolled-back clock is read-only even if
 * its dates would look valid.
 */
export function evaluateLicense(check: LicenseCheck, options: EvaluateLicenseOptions): LicenseEvaluation {
  const now = options.now.getTime();
  const checkedAt = new Date(now).toISOString();
  const tolerance = options.rollbackToleranceMs ?? DEFAULT_ROLLBACK_TOLERANCE_MS;

  if (check.kind === "unconfigured") {
    return { state: "unconfigured", canWrite: false, reason: "public_key_missing", checkedAt };
  }
  if (check.kind === "missing") {
    return { state: "unlicensed", canWrite: false, reason: "token_missing", checkedAt };
  }
  if (check.kind === "invalid") {
    const reason: LicenseReason = check.code === "format" || check.code === "payload" || check.code === "signature" ? check.code : "signature";
    return { state: "invalid", canWrite: false, reason, checkedAt };
  }

  const { payload } = check;
  const base = {
    checkedAt,
    licenseId: payload.licenseId,
    plan: payload.plan,
    shopSlug: payload.shopSlug,
    validUntil: payload.validUntil,
    graceUntil: new Date(Date.parse(payload.validUntil) + payload.graceDays * DAY_MS).toISOString(),
  };

  if (options.expectedShopSlug && payload.shopSlug !== options.expectedShopSlug) {
    return { ...base, state: "invalid", canWrite: false, reason: "shop_mismatch" };
  }
  if (payload.shopId && options.expectedShopId && payload.shopId !== options.expectedShopId) {
    return { ...base, state: "invalid", canWrite: false, reason: "shop_id_mismatch" };
  }

  const issued = Date.parse(payload.issuedAt);
  const valid = Date.parse(payload.validUntil);
  const graceUntil = valid + payload.graceDays * DAY_MS;

  if (issued > now + tolerance) {
    return { ...base, state: "invalid", canWrite: false, reason: "not_yet_valid" };
  }
  if (options.lastSeenAt && now < options.lastSeenAt.getTime() - tolerance) {
    return { ...base, state: "clock_tamper", canWrite: false, reason: "clock_rollback" };
  }
  if (now <= valid) {
    return { ...base, state: "active", canWrite: true, reason: "ok", daysUntilExpiry: daysBetween(now, valid) };
  }
  if (now <= graceUntil) {
    return {
      ...base,
      state: "grace",
      canWrite: true,
      reason: "ok",
      daysUntilExpiry: 0,
      graceDaysRemaining: daysBetween(now, graceUntil),
    };
  }
  return { ...base, state: "expired", canWrite: false, reason: "expired" };
}
