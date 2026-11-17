import { createHash, randomBytes } from "node:crypto";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** 256-bit random secret for cookies and one-time codes (CSPRNG). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only this digest is stored; a database leak does not reveal usable tokens. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedToken(value: string): boolean {
  return TOKEN.test(value);
}
