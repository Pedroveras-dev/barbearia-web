import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Time-based one-time codes (RFC 6238 over RFC 4226): HMAC-SHA1, 30 s steps,
 * 6 digits, the format every authenticator app accepts. Pure: `now` comes in.
 */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Accepted clock drift: one step before and after (±30 s). */
export const TOTP_WINDOW = 1;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer | null {
  const clean = text.replace(/[\s=-]/g, "").toUpperCase();
  if (!/^[A-Z2-7]+$/.test(clean)) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    value = (value << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** New 160-bit secret (RFC 4226 recommendation), in base32 for the app. */
export const newTotpSecret = (): string => base32Encode(randomBytes(20));

export const stepAt = (now: Date): number => Math.floor(now.getTime() / 1000 / TOTP_STEP_SECONDS);

/** HOTP value of one counter (RFC 4226 §5.3), zero-padded. */
export function hotp(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac("sha1", secret).update(message).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return code.toString().padStart(digits, "0");
}

/**
 * The step a code matches within the window, or null. The caller refuses a
 * step not newer than the last one used (a code works only once).
 */
export function matchTotp(secretBase32: string, code: string, now: Date): number | null {
  const secret = base32Decode(secretBase32);
  const typed = code.replace(/\s/g, "");
  if (!secret || secret.length === 0 || !/^\d{6}$/.test(typed)) return null;
  const current = stepAt(now);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
    const expected = hotp(secret, current + delta);
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(typed))) return current + delta;
  }
  return null;
}

/** otpauth URI for the app (label "Barbearia Web:<shop> <user>"). */
export function otpauthUri(input: { secret: string; issuer: string; account: string }): string {
  const label = encodeURIComponent(`${input.issuer}:${input.account}`);
  const params = new URLSearchParams({ secret: input.secret, issuer: input.issuer, algorithm: "SHA1", digits: String(TOTP_DIGITS), period: String(TOTP_STEP_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Recovery codes: 10 × 10 characters from an unambiguous alphabet, shown once and stored hashed. */
const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function newRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(10);
    const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join("");
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

export const normalizeRecoveryCode = (code: string): string | null => {
  const clean = code.trim().toLowerCase().replace(/[\s-]/g, "");
  return /^[a-hj-km-np-z2-9]{10}$/.test(clean) ? `${clean.slice(0, 5)}-${clean.slice(5)}` : null;
};
