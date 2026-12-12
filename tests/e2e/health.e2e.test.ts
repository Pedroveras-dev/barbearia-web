import { inject, describe, expect, it } from "vitest";

import { get } from "./http";

/**
 * B6 over HTTP: the installation health endpoint lives on the platform host.
 * The public body is a small status envelope; the full report (database,
 * licence, disk, backups) only answers with the token configured at install
 * time. The server runs with one fresh fake backup (global-setup).
 */
const PLATFORM = "barbearia.test";
const healthToken = inject("healthToken");

describe("public health", () => {
  it("answers 200 with a minimal envelope and no internals", async () => {
    const res = await get("/api/health", { host: PLATFORM });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");

    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["checkedAt", "status", "uptimeSeconds", "version"]);
    expect(body.status).not.toBe("failing");
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(Number.isFinite(body.uptimeSeconds)).toBe(true);
    expect(Number.isFinite(Date.parse(String(body.checkedAt)))).toBe(true);
  });

  it("never exposes database, licence, paths or backup names without the token", async () => {
    const headersList: Record<string, string>[] = [{ host: PLATFORM }, { host: PLATFORM, "x-health-token": "errado-mas-com-tamanho-suficiente" }];
    for (const headers of headersList) {
      const res = await get("/api/health", { host: PLATFORM, ...headers });
      expect(res.body).not.toMatch(/postgres|drizzle|LICENSE|\.dump|backups|checks/i);
    }
  });

  it("does not answer health on a shop host", async () => {
    const res = await get("/api/health", { host: `a.${PLATFORM}` });
    expect(res.status).toBe(404);
  });
});

describe("detailed health", () => {
  it("returns every check with the token, naming the database and licence state", async () => {
    const res = await get("/api/health", { host: PLATFORM, "x-health-token": healthToken });
    expect(res.status).toBe(200);

    const body = JSON.parse(res.body) as {
      status: string;
      checks: Record<string, { level: string; summary: string; details: Record<string, unknown> }>;
    };
    expect(Object.keys(body.checks).sort()).toEqual(["backups", "database", "disk", "license"]);
    expect(body.checks.database.level).toBe("ok");
    expect(body.checks.database.details.appliedMigrations).toBeGreaterThan(0);
    expect(body.checks.database.details.pendingMigrations).toBe(0);
    expect(body.checks.backups.level).toBe("ok");
    expect(body.checks.backups.details.count).toBe(1);
    expect(body.checks.disk.level).toBe("ok");
    expect(["ok", "warn", "fail"]).toContain(body.checks.license.level);
    expect(body.checks.license.details.state).toBeTruthy();
  });

  it("accepts the token as a Bearer credential too", async () => {
    const res = await get("/api/health", { host: PLATFORM, authorization: `Bearer ${healthToken}` });
    const body = JSON.parse(res.body) as { checks?: unknown };
    expect(body.checks).toBeDefined();
  });

  it("ignores a short token, so a trivial HEALTH_TOKEN can never protect details", async () => {
    const res = await get("/api/health", { host: PLATFORM, "x-health-token": "curto" });
    const body = JSON.parse(res.body) as { checks?: unknown };
    expect(body.checks).toBeUndefined();
  });
});
