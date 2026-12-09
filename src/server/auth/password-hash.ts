import "server-only";

import { hash, verify, type Algorithm, type Options } from "@node-rs/argon2";

import { processSingleton } from "@/lib/process-singleton";
import { getProtectionConfig } from "@/server/protection/config";
import { createKeyGate, GateBusyError, isGateBusy, type KeyGate } from "@/server/protection/key-gate";

/**
 * Argon2id with the OWASP Password Storage minimum (m = 19 MiB, t = 2, p = 1).
 * Stored as a PHC string, so parameters can be raised later and old hashes
 * upgraded on the next successful login (`needsRehash`).
 */
const OPTIONS: Options = { algorithm: 2 as Algorithm, memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const CURRENT_PREFIX = "$argon2id$v=19$m=19456,t=2,p=1$";

/** One per process (src/lib/process-singleton.ts), or each bundle would have its own limit. */
const state = processSingleton<{ dummyHash?: Promise<string>; gate?: KeyGate }>("argon2", () => ({}));

/** Raised when too many Argon2 computations are running or waiting (memory guard). */
export class PasswordHashBusyError extends GateBusyError {
  constructor() {
    super();
    this.name = "PasswordHashBusyError";
  }
}

/** By name, never instanceof (see isGateBusy). */
export const isPasswordHashBusy = isGateBusy;

/**
 * Every Argon2 computation (hash or verify, including the dummy one for unknown
 * users) runs inside a process-wide limit: each takes about 19 MiB, and login
 * needs no session, so without this many simultaneous logins with random
 * usernames could exhaust the server's memory (security review of 09/12).
 */
async function limited<T>(work: () => Promise<T>): Promise<T> {
  const config = getProtectionConfig();
  state.gate ??= createKeyGate({ maxConcurrent: config.ARGON2_MAX_CONCURRENT, maxQueue: config.ARGON2_MAX_QUEUE, waitMs: config.ARGON2_WAIT_MS });
  try {
    return await state.gate.run("argon2", work);
  } catch (error) {
    if (isGateBusy(error)) throw new PasswordHashBusyError();
    throw error;
  }
}

export function hashPassword(normalizedPassword: string): Promise<string> {
  return limited(() => hash(normalizedPassword, OPTIONS));
}

/**
 * Verifies against the stored hash. Without a usable hash (unknown user,
 * deactivated, password not set yet) it still runs one Argon2 verification on
 * a dummy hash, so the response time does not reveal whether the user exists.
 */
export async function verifyPassword(storedHash: string | null, normalizedPassword: string): Promise<boolean> {
  if (!storedHash) {
    // A refusal while computing it must not stay cached: the next login tries again.
    state.dummyHash ??= limited(() => hash("dummy-password-for-timing-equalization", OPTIONS)).catch((error: unknown) => {
      state.dummyHash = undefined;
      throw error;
    });
    await safeVerify(await state.dummyHash, normalizedPassword);
    return false;
  }
  return safeVerify(storedHash, normalizedPassword);
}

export function needsRehash(storedHash: string): boolean {
  return !storedHash.startsWith(CURRENT_PREFIX);
}

async function safeVerify(storedHash: string, password: string): Promise<boolean> {
  return limited(async () => {
    try {
      return await verify(storedHash, password);
    } catch {
      return false;
    }
  });
}

/** Tests only: forget the gate, or replace it with tighter limits. */
export function resetPasswordHashGate(limits?: { maxConcurrent: number; maxQueue: number; waitMs: number }): void {
  state.gate = limits ? createKeyGate(limits) : undefined;
}
