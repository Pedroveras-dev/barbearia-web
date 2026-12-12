import { createPublicKey, verify } from "node:crypto";

/**
 * Minimal, dependency-free verification of the offline licence, so the
 * installer refuses a wrong token before the shop starts (the app verifies it
 * again at every read). Same format as `src/server/license/contract.ts`:
 *
 *   bwlic1.<base64url(payload JSON)>.<base64url(Ed25519 signature)>
 */
const PREFIX = "bwlic1";

export function splitLicenseToken(token) {
  const parts = String(token ?? "").trim().split(".");
  if (parts.length !== 3) throw new Error("Licença: formato inválido (esperado bwlic1.<payload>.<assinatura>)");
  if (parts[0] !== PREFIX) throw new Error(`Licença: prefixo inválido (esperado ${PREFIX})`);
  if (parts[1].length === 0 || parts[2].length === 0) throw new Error("Licença: token incompleto");
  return { payloadSegment: parts[1], signatureSegment: parts[2] };
}

export function loadPublicKey(value) {
  const trimmed = String(value ?? "").trim();
  if (trimmed.length === 0) throw new Error("Licença: chave pública ausente");
  try {
    return trimmed.includes("-----BEGIN")
      ? createPublicKey(trimmed)
      : createPublicKey({ key: Buffer.from(trimmed, "base64url"), format: "der", type: "spki" });
  } catch {
    throw new Error("Licença: chave pública inválida (Ed25519)");
  }
}

export function verifyLicenseToken({ token, publicKey }) {
  const { payloadSegment, signatureSegment } = splitLicenseToken(token);
  const key = loadPublicKey(publicKey);
  const valid = verify(null, Buffer.from(payloadSegment, "utf8"), key, Buffer.from(signatureSegment, "base64url"));
  if (!valid) throw new Error("Licença: assinatura não confere com a chave pública");
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8"));
  } catch {
    throw new Error("Licença: payload ilegível");
  }
  if (payload?.v !== 1 || typeof payload?.shopSlug !== "string") throw new Error("Licença: payload inválido");
  return payload;
}
