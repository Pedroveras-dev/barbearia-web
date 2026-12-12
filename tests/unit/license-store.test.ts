import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addDays, type LicensePayload } from "@/server/license/contract";
import { generateKeyPair, issueToken } from "@/server/license/crypto";
import {
  inspectLicense,
  installLicense,
  readLicenseToken,
  removeInstalledLicense,
} from "@/server/license/store";

const ISSUED_AT = new Date("2026-01-01T12:00:00.000Z");
const keys = generateKeyPair();

const payload: LicensePayload = {
  v: 1,
  licenseId: "6f1a1f9e-6a2b-4c3d-8e4f-5a6b7c8d9e0f",
  shopSlug: "barbearia-do-ze",
  plan: "base",
  issuedAt: ISSUED_AT.toISOString(),
  validUntil: addDays(ISSUED_AT, 30),
  graceDays: 15,
};

let dir: string;
let tokenPath: string;
let clockPath: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "bw-licence-"));
  tokenPath = join(dir, "licence", "license.json");
  clockPath = join(dir, "licence", "state.json");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function install(): Promise<string> {
  const token = issueToken(payload, keys.privateKey);
  await installLicense({ token, publicKey: keys.publicKey, tokenPath, expectedShopSlug: "barbearia-do-ze" });
  return token;
}

describe("licence store", () => {
  it("installs a verified token atomically and creates its folder", async () => {
    const token = await install();
    expect((await readFile(tokenPath, "utf8")).trim()).toBe(token);
    await expect(readLicenseToken(tokenPath)).resolves.toBe(token);
  });

  it("refuses to install another shop's token or a tampered one", async () => {
    const token = issueToken(payload, keys.privateKey);
    await expect(
      installLicense({ token, publicKey: keys.publicKey, tokenPath, expectedShopSlug: "outra-barbearia" }),
    ).rejects.toThrow(/another shop/i);

    const tampered = token.replace(/\.[^.]+$/, ".AAAA");
    await expect(installLicense({ token: tampered, publicKey: keys.publicKey, tokenPath })).rejects.toThrow(/signature/i);
    await expect(readLicenseToken(tokenPath)).resolves.toBeNull();
  });

  it("evaluates an installed licence and persists the newest clock it saw", async () => {
    await install();
    const now = new Date("2026-01-10T12:00:00.000Z");
    const snapshot = await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey, now });

    expect(snapshot.evaluation).toMatchObject({ state: "active", canWrite: true, daysUntilExpiry: 21 });
    expect(snapshot.payload?.shopSlug).toBe("barbearia-do-ze");
    expect(JSON.parse(await readFile(clockPath, "utf8"))).toEqual({ lastSeenAt: now.toISOString() });
  });

  it("detects a clock moved backwards after a newer check", async () => {
    await install();
    const newer = new Date("2026-01-20T12:00:00.000Z");
    await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey, now: newer });

    const older = new Date(newer.getTime() - 60 * 60_000);
    const snapshot = await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey, now: older });
    expect(snapshot.evaluation).toMatchObject({ state: "clock_tamper", canWrite: false, reason: "clock_rollback" });
    // The rolled-back instant never overwrites the baseline.
    expect(JSON.parse(await readFile(clockPath, "utf8"))).toEqual({ lastSeenAt: newer.toISOString() });
  });

  it("does not move the clock when asked for a read-only check", async () => {
    await install();
    await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey, now: new Date("2026-01-10T12:00:00.000Z"), updateClock: false });
    await expect(readFile(clockPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("reports unconfigured, unlicensed and invalid without throwing", async () => {
    expect((await inspectLicense({ tokenPath, clockPath, publicKey: null })).evaluation.state).toBe("unconfigured");
    expect((await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey })).evaluation.state).toBe("unlicensed");

    await mkdir(join(dir, "licence"), { recursive: true });
    await writeFile(tokenPath, "garbage", "utf8");
    expect((await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey })).evaluation.state).toBe("invalid");
  });

  it("accepts a JSON file with a token field", async () => {
    const token = issueToken(payload, keys.privateKey);
    await mkdir(join(dir, "licence"), { recursive: true });
    await writeFile(tokenPath, JSON.stringify({ token }), "utf8");
    await expect(readLicenseToken(tokenPath)).resolves.toBe(token);

    const snapshot = await inspectLicense({ tokenPath, clockPath, publicKey: keys.publicKey, now: new Date("2026-01-10T12:00:00.000Z") });
    expect(snapshot.evaluation.state).toBe("active");
  });

  it("removes an installed licence", async () => {
    await install();
    await removeInstalledLicense(tokenPath);
    await expect(readLicenseToken(tokenPath)).resolves.toBeNull();
  });
});
