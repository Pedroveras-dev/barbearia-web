import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Secrets at rest (guide 3.1): AES-256-GCM, random 12-byte IV per value,
 * `shopId` bound as additional data so a ciphertext copied to another shop's
 * row does not decrypt. Format: "v1.<iv>.<tag>.<ciphertext>" (base64url).
 */
export function encryptSecret(plain: string, keyHex: string, shopId: string): string {
  const key = Buffer.from(keyHex, "hex");
  if (key.length !== 32) throw new Error("Invalid encryption key");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(shopId, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(sealed: string, keyHex: string, shopId: string): string {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || data === undefined) throw new Error("Invalid sealed secret");
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(shopId, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload, "utf8").digest("base64url");

/**
 * OAuth `state`: shop, user, expiry and a nonce, signed with a key derived
 * from the encryption key. The callback accepts it only before it expires;
 * the authorization code itself is single-use at the provider.
 */
export function signState(data: { shopId: string; userId: string; expiresAt: number }, keyHex: string): string {
  const payload = Buffer.from(JSON.stringify({ ...data, n: randomBytes(12).toString("base64url") }), "utf8").toString("base64url");
  return `${payload}.${sign(payload, `state:${keyHex}`)}`;
}

export function verifyState(state: string, keyHex: string, now: Date): { shopId: string; userId: string } | null {
  const [payload, mac] = state.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload, `state:${keyHex}`));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { shopId?: unknown; userId?: unknown; expiresAt?: unknown };
    if (typeof data.shopId !== "string" || typeof data.userId !== "string" || typeof data.expiresAt !== "number") return null;
    return data.expiresAt > now.getTime() ? { shopId: data.shopId, userId: data.userId } : null;
  } catch {
    return null;
  }
}

/**
 * Mercado Pago webhook signature: header `x-signature: ts=<ts>,v1=<hex>`,
 * HMAC-SHA256 with the application's webhook secret over the manifest
 * "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" (parts missing from the
 * request are left out). NOTE: the manifest follows Mercado Pago's SDK
 * validator; it was NOT confirmed in the official pages read on 12/12/2026
 * and must be validated in the sandbox before production. Security does not
 * rest on it alone: the payment is always re-read from the provider.
 */
export function verifyMercadoPagoSignature(input: { header: string | null; requestId: string | null; dataId: string | null; secret: string; now: Date; toleranceSeconds?: number }): boolean {
  if (!input.header) return false;
  const parts = Object.fromEntries(input.header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^\d{1,13}$/.test(ts) || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  const tsMs = ts.length > 10 ? Number(ts) : Number(ts) * 1000;
  if (Math.abs(input.now.getTime() - tsMs) > (input.toleranceSeconds ?? 600) * 1000) return false;
  const id = input.dataId && /^[a-z0-9]+$/i.test(input.dataId) ? input.dataId.toLowerCase() : input.dataId;
  let manifest = "";
  if (id) manifest += `id:${id};`;
  if (input.requestId) manifest += `request-id:${input.requestId};`;
  manifest += `ts:${ts};`;
  const expected = Buffer.from(createHmac("sha256", input.secret).update(manifest, "utf8").digest("hex"), "utf8");
  const given = Buffer.from(v1.toLowerCase(), "utf8");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
