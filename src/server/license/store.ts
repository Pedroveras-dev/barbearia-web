import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { z } from "zod";

import { verifyToken, type VerifiedLicense } from "./crypto";
import { LicenseError } from "./contract";
import { evaluateLicense, type LicenseCheck, type LicenseEvaluation } from "./policy";

/**
 * File-based storage of the installed licence. One licence per installation
 * (the on-premise model has one shop per machine), so it does not live in the
 * tenant database and survives a database restore untouched.
 */

const clockStateSchema = z.object({ lastSeenAt: z.string().refine((value) => Number.isFinite(Date.parse(value)), "Invalid date") });

export type LicenseStoreOptions = {
  tokenPath: string;
  clockPath: string;
  publicKey?: string | null;
  now?: Date;
  expectedShopSlug?: string | null;
  expectedShopId?: string | null;
  rollbackToleranceMs?: number;
  /** Set to false for read-only checks (e.g. diagnostics) that must not move the clock forward. */
  updateClock?: boolean;
};

export type LicenseSnapshot = {
  evaluation: LicenseEvaluation;
  payload?: VerifiedLicense["payload"];
  token?: string;
};

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Accepts the raw compact token or a JSON file with a `token` field. */
export async function readLicenseToken(path: string): Promise<string | null> {
  const text = await readText(path);
  if (text === null) return null;
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === "object" && parsed !== null && "token" in parsed && typeof parsed.token === "string") {
        return parsed.token.trim() || null;
      }
    } catch {
      return trimmed;
    }
    return trimmed;
  }
  return trimmed;
}

async function writeAtomic(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, contents, { encoding: "utf8", mode: 0o600 });
  await rename(temporary, path);
}

async function readClock(path: string): Promise<Date | null> {
  const text = await readText(path);
  if (text === null) return null;
  try {
    const parsed = clockStateSchema.safeParse(JSON.parse(text));
    return parsed.success ? new Date(parsed.data.lastSeenAt) : null;
  } catch {
    return null;
  }
}

async function writeClock(path: string, now: Date): Promise<void> {
  await writeAtomic(path, `${JSON.stringify({ lastSeenAt: now.toISOString() })}\n`);
}

/** Verifies the token and evaluates it against the persisted clock. Never throws for a bad licence. */
export async function inspectLicense(options: LicenseStoreOptions): Promise<LicenseSnapshot> {
  const now = options.now ?? new Date();
  const rollbackToleranceMs = options.rollbackToleranceMs;

  if (!options.publicKey) {
    return { evaluation: evaluateLicense({ kind: "unconfigured" }, { now, rollbackToleranceMs }) };
  }

  const token = await readLicenseToken(options.tokenPath);
  if (!token) {
    return { evaluation: evaluateLicense({ kind: "missing" }, { now, rollbackToleranceMs }) };
  }

  let check: LicenseCheck;
  let payload: VerifiedLicense["payload"] | undefined;
  try {
    const verified = verifyToken(token, options.publicKey);
    payload = verified.payload;
    check = { kind: "verified", payload };
  } catch (error) {
    const code = error instanceof LicenseError ? error.code : "signature";
    check = { kind: "invalid", code };
  }

  const lastSeenAt = await readClock(options.clockPath);
  const evaluation = evaluateLicense(check, {
    now,
    lastSeenAt,
    expectedShopSlug: options.expectedShopSlug,
    expectedShopId: options.expectedShopId,
    rollbackToleranceMs,
  });

  if (payload && options.updateClock !== false && evaluation.state !== "clock_tamper") {
    if (!lastSeenAt || now.getTime() > lastSeenAt.getTime()) await writeClock(options.clockPath, now);
  }

  return { evaluation, payload, token };
}

/** Verifies before writing: an invalid token is never installed. Returns the payload for confirmation. */
export async function installLicense(input: {
  token: string;
  publicKey: string;
  tokenPath: string;
  expectedShopSlug?: string | null;
  expectedShopId?: string | null;
}): Promise<VerifiedLicense["payload"]> {
  const verified = verifyToken(input.token.trim(), input.publicKey);
  if (input.expectedShopSlug && verified.payload.shopSlug !== input.expectedShopSlug) {
    throw new LicenseError("payload", "Licence belongs to another shop");
  }
  if (verified.payload.shopId && input.expectedShopId && verified.payload.shopId !== input.expectedShopId) {
    throw new LicenseError("payload", "Licence belongs to another shop id");
  }
  await writeAtomic(input.tokenPath, `${input.token.trim()}\n`);
  return verified.payload;
}

export async function removeInstalledLicense(tokenPath: string): Promise<void> {
  await rm(tokenPath, { force: true });
}
