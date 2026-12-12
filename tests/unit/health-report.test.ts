import { describe, expect, it } from "vitest";

import {
  BACKUP_WARN_HOURS,
  backupsCheck,
  buildReport,
  databaseCheck,
  diskCheck,
  licenseCheck,
  overallStatus,
  type Check,
} from "@/server/diagnostics/report";

const T = new Date("2026-12-12T18:00:00.000Z");

const ok = (level: Check["level"] = "ok"): Check => ({ level, summary: "x", details: {} });

describe("overall status", () => {
  it("is ok only when every check is ok", () => {
    expect(overallStatus({ a: ok(), b: ok() })).toBe("ok");
  });

  it("degrades on a warning and fails on a failure", () => {
    expect(overallStatus({ a: ok(), b: ok("warn") })).toBe("degraded");
    expect(overallStatus({ a: ok("warn"), b: ok("fail") })).toBe("failing");
  });
});

describe("database check", () => {
  it("fails when the database does not answer", () => {
    const check = databaseCheck({ ok: false, error: "ECONNREFUSED" });
    expect(check.level).toBe("fail");
    expect(check.details.error).toBe("ECONNREFUSED");
  });

  it("warns while migrations are pending", () => {
    const check = databaseCheck({ ok: true, latencyMs: 4, appliedMigrations: 7, totalMigrations: 8 });
    expect(check.level).toBe("warn");
    expect(check.details.pendingMigrations).toBe(1);
  });

  it("is ok with every migration applied, and names the last one", () => {
    const check = databaseCheck({
      ok: true,
      latencyMs: 4,
      appliedMigrations: 8,
      totalMigrations: 8,
      lastMigration: "0007_fotos_autorizadas",
    });
    expect(check.level).toBe("ok");
    expect(check.details.lastMigration).toBe("0007_fotos_autorizadas");
  });

  it("does not invent pending migrations when the journal is unreadable", () => {
    const check = databaseCheck({ ok: true, appliedMigrations: 8 });
    expect(check.level).toBe("ok");
    expect(check.details.pendingMigrations).toBeNull();
  });
});

describe("licence check", () => {
  it("is ok while active", () => {
    expect(licenseCheck({ state: "active", canWrite: true, daysUntilExpiry: 21 }).level).toBe("ok");
  });

  it("warns during tolerance and fails when read-only states are reached", () => {
    expect(licenseCheck({ state: "grace", canWrite: true, graceDaysRemaining: 9 }).level).toBe("warn");
    for (const state of ["expired", "invalid", "unlicensed", "clock_tamper"]) {
      const check = licenseCheck({ state, canWrite: false });
      expect(check.level).toBe("fail");
      expect(check.details.canWrite).toBe(false);
    }
  });

  it("treats an installation without a public key as a warning, not an outage", () => {
    expect(licenseCheck({ state: "unconfigured", canWrite: false }).level).toBe("warn");
  });
});

describe("disk check", () => {
  it("warns below 1 GiB and fails below 200 MiB", () => {
    expect(diskCheck({ freeBytes: 4 * 1024 ** 3, totalBytes: 100 * 1024 ** 3 }).level).toBe("ok");
    expect(diskCheck({ freeBytes: 500 * 1024 ** 2, totalBytes: 100 * 1024 ** 3 }).level).toBe("warn");
    expect(diskCheck({ freeBytes: 100 * 1024 ** 2, totalBytes: 100 * 1024 ** 3 }).level).toBe("fail");
  });

  it("reports the free percentage", () => {
    expect(diskCheck({ freeBytes: 50, totalBytes: 200 }).details.freePercent).toBe(25);
    expect(diskCheck({ freeBytes: 0, totalBytes: 0 }).details.freePercent).toBeNull();
  });
});

describe("backup check", () => {
  it("warns when there is no backup yet", () => {
    const check = backupsCheck({ count: 0, lastAt: null, lastSizeBytes: null, now: T });
    expect(check.level).toBe("warn");
  });

  it("is ok with a recent backup and warns when it is old", () => {
    const recent = new Date(T.getTime() - 2 * 3_600_000).toISOString();
    expect(backupsCheck({ count: 3, lastAt: recent, lastSizeBytes: 1024, now: T }).level).toBe("ok");

    const old = new Date(T.getTime() - (BACKUP_WARN_HOURS + 1) * 3_600_000).toISOString();
    const check = backupsCheck({ count: 3, lastAt: old, lastSizeBytes: 1024, now: T });
    expect(check.level).toBe("warn");
    expect(check.details.ageHours).toBe(BACKUP_WARN_HOURS + 1);
  });
});

describe("report", () => {
  it("carries version, uptime and the instant of the check", () => {
    const report = buildReport({
      version: "0.1.0",
      uptimeSeconds: 12.4,
      now: T,
      checks: { database: databaseCheck({ ok: true }), license: licenseCheck({ state: "active", canWrite: true }) },
    });
    expect(report).toMatchObject({ status: "ok", version: "0.1.0", uptimeSeconds: 12, checkedAt: T.toISOString() });
  });
});
