import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed URLs of the LOCAL driver (development and tests), equivalent to an
 * R2 presigned GET: only the signature authorizes. HMAC-SHA256 over
 * `shopId|key|exp`, so a URL issued for shop A fails on B's host, and any
 * change to the key or the expiry invalidates it. Pure: the caller passes `now`.
 */
const EXP_PATTERN = /^[1-9][0-9]{0,11}$/;
const SIG_PATTERN = /^[0-9a-f]{64}$/;

function mac(secret: string, shopId: string, key: string, exp: number): Buffer {
  return createHmac("sha256", secret).update(`${shopId}|${key}|${exp}`).digest();
}

/** `exp` is in whole seconds since the epoch; the URL is valid while now < exp. */
export function signLocal(input: { secret: string; shopId: string; key: string; now: Date; seconds: number }): {
  exp: number;
  sig: string;
  expiresAt: Date;
} {
  const exp = Math.floor(input.now.getTime() / 1000) + input.seconds;
  return { exp, sig: mac(input.secret, input.shopId, input.key, exp).toString("hex"), expiresAt: new Date(exp * 1000) };
}

export function verifyLocal(input: { secret: string; shopId: string; key: string; exp: string | null; sig: string | null; now: Date }): boolean {
  if (input.exp === null || input.sig === null || !EXP_PATTERN.test(input.exp) || !SIG_PATTERN.test(input.sig)) return false;
  const exp = Number(input.exp);
  if (!(input.now.getTime() < exp * 1000)) return false;
  const expected = mac(input.secret, input.shopId, input.key, exp);
  const given = Buffer.from(input.sig, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
