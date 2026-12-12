import { z } from "zod";

/**
 * Offline signed licence (Plano Base). The platform team holds the Ed25519
 * private key; the installation only carries the public key and a signed
 * token, so it can validate without any network call.
 *
 * Format (compact, safe to paste in a file or a message):
 *   bwlic1.<base64url(payload JSON)>.<base64url(signature)>
 *
 * The signature covers the exact payload segment bytes. Verification therefore
 * never re-serialises the JSON: any byte changed invalidates the token.
 */

export const LICENSE_PREFIX = "bwlic1";
export const LICENSE_PLAN = "base";
export const LICENSE_MAX_TOKEN_BYTES = 4096;
/** Product rule: 30 days of validity and 15 days of tolerance before read-only. */
export const LICENSE_DEFAULT_VALID_DAYS = 30;
export const LICENSE_DEFAULT_GRACE_DAYS = 15;
/** Hard limits, so a typo in the issuer never creates a 10-year licence. */
export const LICENSE_MAX_VALID_DAYS = 400;

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const isoDate = z.string().refine((value) => Number.isFinite(Date.parse(value)), "Invalid date");

export const licensePayloadSchema = z
  .object({
    v: z.literal(1),
    licenseId: z.uuid(),
    /** The shop this licence belongs to (host slug, e.g. "barbearia-do-ze"). */
    shopSlug: z.string().regex(SLUG_PATTERN, "Invalid shop slug"),
    /** Optional stronger binding, filled when the shop id is already known. */
    shopId: z.uuid().optional(),
    plan: z.literal(LICENSE_PLAN),
    issuedAt: isoDate,
    validUntil: isoDate,
    /** Days of tolerance after `validUntil` (writes still allowed). */
    graceDays: z.number().int().min(0).max(90),
    /** Free, non-personal note for the installer (e.g. "piloto 2026-12"). */
    note: z.string().max(200).optional(),
  })
  .superRefine((value, ctx) => {
    const issued = Date.parse(value.issuedAt);
    const valid = Date.parse(value.validUntil);
    if (valid <= issued) {
      ctx.addIssue({ code: "custom", path: ["validUntil"], message: "validUntil must be after issuedAt" });
      return;
    }
    if (valid - issued > LICENSE_MAX_VALID_DAYS * 86_400_000) {
      ctx.addIssue({ code: "custom", path: ["validUntil"], message: "validity is longer than the allowed limit" });
    }
  });

export type LicensePayload = z.infer<typeof licensePayloadSchema>;

export type LicenseErrorCode = "format" | "payload" | "signature";

/** A refused token. `code` is stable and safe to log/expose; the message is not personal. */
export class LicenseError extends Error {
  constructor(
    readonly code: LicenseErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LicenseError";
  }
}

const textEncoder = new TextEncoder();

/** Deterministic JSON: fixed key order, optional fields omitted when empty. */
export function serializePayload(payload: LicensePayload): string {
  return JSON.stringify({
    v: payload.v,
    licenseId: payload.licenseId,
    shopSlug: payload.shopSlug,
    ...(payload.shopId ? { shopId: payload.shopId } : {}),
    plan: payload.plan,
    issuedAt: payload.issuedAt,
    validUntil: payload.validUntil,
    graceDays: payload.graceDays,
    ...(payload.note ? { note: payload.note } : {}),
  });
}

/** Splits a compact token and validates its shape. Throws `LicenseError("format")`. */
export function splitToken(token: string): { prefix: string; payloadSegment: string; signatureSegment: string } {
  if (token.length === 0 || token.length > LICENSE_MAX_TOKEN_BYTES) {
    throw new LicenseError("format", "Licence token is empty or too long");
  }
  const parts = token.trim().split(".");
  if (parts.length !== 3) throw new LicenseError("format", "Licence token must have three segments");
  const [prefix, payloadSegment, signatureSegment] = parts;
  if (prefix !== LICENSE_PREFIX) throw new LicenseError("format", "Unknown licence version");
  if (!payloadSegment || !signatureSegment) throw new LicenseError("format", "Licence token has an empty segment");
  return { prefix, payloadSegment, signatureSegment };
}

/** Decodes and schema-validates the payload. Throws `LicenseError("payload")`. */
export function decodePayload(payloadSegment: string): { payload: LicensePayload; serializedBytes: Uint8Array } {
  let raw: string;
  try {
    raw = Buffer.from(payloadSegment, "base64url").toString("utf8");
  } catch {
    throw new LicenseError("payload", "Licence payload is not valid base64url");
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new LicenseError("payload", "Licence payload is not valid JSON");
  }
  const parsed = licensePayloadSchema.safeParse(json);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(", ");
    throw new LicenseError("payload", `Invalid licence payload: ${fields}`);
  }
  return { payload: parsed.data, serializedBytes: textEncoder.encode(payloadSegment) };
}

/** Builds the token from an already signed payload segment. */
export function buildToken(payloadSegment: string, signatureSegment: string): string {
  return `${LICENSE_PREFIX}.${payloadSegment}.${signatureSegment}`;
}

/** Adds `days` to an instant and returns an ISO string (UTC, milliseconds kept). */
export function addDays(from: Date, days: number): string {
  return new Date(from.getTime() + days * 86_400_000).toISOString();
}
