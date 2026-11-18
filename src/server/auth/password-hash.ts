import "server-only";

import { hash, verify, type Algorithm, type Options } from "@node-rs/argon2";

/**
 * Argon2id with the OWASP Password Storage minimum (m = 19 MiB, t = 2, p = 1).
 * Stored as a PHC string, so parameters can be raised later and old hashes
 * upgraded on the next successful login (`needsRehash`).
 */
const OPTIONS: Options = { algorithm: 2 as Algorithm, memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const CURRENT_PREFIX = "$argon2id$v=19$m=19456,t=2,p=1$";

let dummyHash: Promise<string> | undefined;

export function hashPassword(normalizedPassword: string): Promise<string> {
  return hash(normalizedPassword, OPTIONS);
}

/**
 * Verifies against the stored hash. Without a usable hash (unknown user,
 * deactivated, password not set yet) it still runs one Argon2 verification on
 * a dummy hash, so the response time does not reveal whether the user exists.
 */
export async function verifyPassword(storedHash: string | null, normalizedPassword: string): Promise<boolean> {
  if (!storedHash) {
    dummyHash ??= hash("dummy-password-for-timing-equalization", OPTIONS);
    await safeVerify(await dummyHash, normalizedPassword);
    return false;
  }
  return safeVerify(storedHash, normalizedPassword);
}

export function needsRehash(storedHash: string): boolean {
  return !storedHash.startsWith(CURRENT_PREFIX);
}

async function safeVerify(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}
