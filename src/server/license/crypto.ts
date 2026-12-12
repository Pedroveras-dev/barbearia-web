import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";

import { buildToken, decodePayload, LicenseError, serializePayload, splitToken, type LicensePayload } from "./contract";

/**
 * Ed25519 keys as base64url DER (what the installer carries) or PEM (what a
 * person generates with `openssl`). The private key never leaves the platform
 * team's machine and is never part of the installation.
 */
export function loadPublicKey(value: string): KeyObject {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new LicenseError("signature", "Licence public key is empty");
  try {
    return trimmed.includes("-----BEGIN")
      ? createPublicKey(trimmed)
      : createPublicKey({ key: Buffer.from(trimmed, "base64url"), format: "der", type: "spki" });
  } catch {
    throw new LicenseError("signature", "Licence public key is not a valid Ed25519 key");
  }
}

export function loadPrivateKey(value: string): KeyObject {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new LicenseError("signature", "Licence private key is empty");
  try {
    return trimmed.includes("-----BEGIN")
      ? createPrivateKey(trimmed)
      : createPrivateKey({ key: Buffer.from(trimmed, "base64url"), format: "der", type: "pkcs8" });
  } catch {
    throw new LicenseError("signature", "Licence private key is not a valid Ed25519 key");
  }
}

/** New Ed25519 pair, both sides as base64url DER. The private key is printed once by the issuer. */
export function generateKeyPair(): { publicKey: string; privateKey: string } {
  const pair = generateKeyPairSync("ed25519");
  return {
    publicKey: pair.publicKey.export({ format: "der", type: "spki" }).toString("base64url"),
    privateKey: pair.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64url"),
  };
}

/** Signs the payload and returns the compact token. */
export function issueToken(payload: LicensePayload, privateKey: string | KeyObject): string {
  const payloadSegment = Buffer.from(serializePayload(payload), "utf8").toString("base64url");
  const key = typeof privateKey === "string" ? loadPrivateKey(privateKey) : privateKey;
  const signature = sign(null, Buffer.from(payloadSegment, "utf8"), key).toString("base64url");
  return buildToken(payloadSegment, signature);
}

export type VerifiedLicense = { payload: LicensePayload; token: string };

/**
 * Full validation: shape, payload schema and Ed25519 signature. The payload is
 * trusted only after this returns. Throws `LicenseError` otherwise.
 */
export function verifyToken(token: string, publicKey: string | KeyObject): VerifiedLicense {
  const { payloadSegment, signatureSegment } = splitToken(token);
  const key = typeof publicKey === "string" ? loadPublicKey(publicKey) : publicKey;
  let signature: Buffer;
  try {
    signature = Buffer.from(signatureSegment, "base64url");
  } catch {
    throw new LicenseError("signature", "Licence signature is not valid base64url");
  }
  const valid = verify(null, Buffer.from(payloadSegment, "utf8"), key, signature);
  if (!valid) throw new LicenseError("signature", "Licence signature does not match");
  const { payload } = decodePayload(payloadSegment);
  return { payload, token };
}
