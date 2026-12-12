import { describe, expect, it } from "vitest";

import {
  addDays,
  decodePayload,
  LICENSE_MAX_TOKEN_BYTES,
  LICENSE_PREFIX,
  LicenseError,
  licensePayloadSchema,
  serializePayload,
  splitToken,
  type LicensePayload,
} from "@/server/license/contract";
import { generateKeyPair, issueToken, loadPrivateKey, loadPublicKey, verifyToken } from "@/server/license/crypto";

const SHOP = "barbearia-do-ze";
const ISSUED_AT = new Date("2026-01-01T12:00:00.000Z");

function payload(overrides: Partial<LicensePayload> = {}): LicensePayload {
  return {
    v: 1,
    licenseId: "6f1a1f9e-6a2b-4c3d-8e4f-5a6b7c8d9e0f",
    shopSlug: SHOP,
    plan: "base",
    issuedAt: ISSUED_AT.toISOString(),
    validUntil: addDays(ISSUED_AT, 30),
    graceDays: 15,
    ...overrides,
  };
}

describe("licence payload", () => {
  it("round-trips a signed token and keeps the payload intact", () => {
    const keys = generateKeyPair();
    const token = issueToken(payload({ shopId: "11111111-1111-4111-8111-111111111111", note: "piloto" }), keys.privateKey);

    const verified = verifyToken(token, keys.publicKey);

    expect(verified.payload).toEqual(payload({ shopId: "11111111-1111-4111-8111-111111111111", note: "piloto" }));
    expect(token.startsWith(`${LICENSE_PREFIX}.`)).toBe(true);
    expect(splitToken(token).payloadSegment.length).toBeGreaterThan(0);
  });

  it("serialises optional fields only when present, in a stable order", () => {
    expect(serializePayload(payload())).toBe(
      JSON.stringify({
        v: 1,
        licenseId: "6f1a1f9e-6a2b-4c3d-8e4f-5a6b7c8d9e0f",
        shopSlug: SHOP,
        plan: "base",
        issuedAt: ISSUED_AT.toISOString(),
        validUntil: addDays(ISSUED_AT, 30),
        graceDays: 15,
      }),
    );
  });

  it("refuses a payload changed after signing", () => {
    const keys = generateKeyPair();
    const token = issueToken(payload(), keys.privateKey);
    const [, payloadSegment, signatureSegment] = token.split(".");
    const changed = Buffer.from(
      serializePayload(payload({ validUntil: addDays(ISSUED_AT, 3650) })),
      "utf8",
    ).toString("base64url");

    expect(() => verifyToken(`${LICENSE_PREFIX}.${changed}.${signatureSegment}`, keys.publicKey)).toThrow(LicenseError);
    expect(payloadSegment).not.toBe(changed);
  });

  it("refuses a token signed by another key", () => {
    const mine = generateKeyPair();
    const other = generateKeyPair();
    const token = issueToken(payload(), other.privateKey);

    expect(() => verifyToken(token, mine.publicKey)).toThrow(/signature/i);
  });

  it("refuses malformed structure and oversized tokens", () => {
    const keys = generateKeyPair();
    expect(() => splitToken("")).toThrow(LicenseError);
    expect(() => splitToken("bwlic1.only-two")).toThrow(LicenseError);
    expect(() => splitToken(`other.${"a"}.${"b"}`)).toThrow(LicenseError);
    expect(() => splitToken("x".repeat(LICENSE_MAX_TOKEN_BYTES + 1))).toThrow(/too long/i);
    expect(() => verifyToken(`${LICENSE_PREFIX}.%%%.${"a"}`, keys.publicKey)).toThrow();
  });

  it("rejects payloads outside the product limits", () => {
    expect(() => licensePayloadSchema.parse(payload({ validUntil: addDays(ISSUED_AT, -1) }))).toThrow(/after issuedAt/);
    expect(() => licensePayloadSchema.parse(payload({ graceDays: 91 }))).toThrow();
    expect(() => licensePayloadSchema.parse(payload({ shopSlug: "Barbearia Inválida" }))).toThrow();
    expect(() => licensePayloadSchema.parse({ ...payload(), plan: "pro" })).toThrow();
    expect(() => licensePayloadSchema.parse(payload({ validUntil: addDays(ISSUED_AT, 401) }))).toThrow(/longer/);
  });

  it("decodes a payload segment without trusting it", () => {
    const segment = Buffer.from(serializePayload(payload()), "utf8").toString("base64url");
    expect(decodePayload(segment).payload.shopSlug).toBe(SHOP);
    expect(() => decodePayload(Buffer.from("{}", "utf8").toString("base64url"))).toThrow(/payload/i);
  });

  it("loads PEM and base64url keys interchangeably", () => {
    const keys = generateKeyPair();
    const privateKey = loadPrivateKey(keys.privateKey);
    const publicKey = loadPublicKey(keys.publicKey);
    const token = issueToken(payload(), privateKey);
    expect(verifyToken(token, publicKey).payload.shopSlug).toBe(SHOP);

    const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
    expect(verifyToken(issueToken(payload(), pem), publicKey).payload.shopSlug).toBe(SHOP);
  });
});
