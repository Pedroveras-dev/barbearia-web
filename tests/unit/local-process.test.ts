import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { shouldCopy } from "../../scripts/local/install.mjs";
import {
  STARTUP_GRACE_MS,
  isStarting,
  readPidFile,
  removePidFile,
  restartPlan,
  writePidFile,
} from "../../scripts/local/lib/app-process.mjs";

const dirs: string[] = [];
function pidFile() {
  const dir = mkdtempSync(join(tmpdir(), "barbearia-pid-"));
  dirs.push(dir);
  return join(dir, "app.pid");
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const T0 = new Date("2026-12-12T12:00:00.000Z");

describe("bundle copy over an installation", () => {
  it("skips only the installation's data folder and the build cache", () => {
    expect(shouldCopy("")).toBe(true);
    expect(shouldCopy("server.js")).toBe(true);
    expect(shouldCopy("data")).toBe(false);
    expect(shouldCopy("data\\license.json")).toBe(false);
    expect(shouldCopy("data/postgres/PG_VERSION")).toBe(false);
    expect(shouldCopy(".next\\cache\\images")).toBe(false);
    expect(shouldCopy(".next/cache")).toBe(false);
    expect(shouldCopy(".next\\static\\chunks\\a.js")).toBe(true);
    // Package folders named "data" are part of the application.
    expect(shouldCopy("node_modules\\some-lib\\data\\table.json")).toBe(true);
    expect(shouldCopy("database.txt")).toBe(true);
  });
});

describe("app pid file", () => {
  it("round-trips both pids and the start time", () => {
    const file = pidFile();
    writePidFile(file, { pid: 100, serverPid: 200, now: T0 });
    expect(readPidFile(file, { now: T0.getTime() })).toEqual({ pid: 100, serverPid: 200, startedAt: T0 });
  });

  it("ignores missing, malformed and pre-boot files", () => {
    const file = pidFile();
    expect(readPidFile(file)).toBeNull();
    writeFileSync(file, "não é json");
    expect(readPidFile(file)).toBeNull();
    writeFileSync(file, JSON.stringify({ pid: -1, startedAt: T0.toISOString() }));
    expect(readPidFile(file)).toBeNull();
    writePidFile(file, { pid: 100, now: T0 });
    // Booted 10 minutes ago, file written an hour ago: the pid may belong to another program now.
    expect(readPidFile(file, { now: T0.getTime() + 3_600_000, uptimeSeconds: 600 })).toBeNull();
    expect(readPidFile(file, { now: T0.getTime() + 60_000, uptimeSeconds: 600 })?.pid).toBe(100);
  });

  it("is removed only by the process that wrote it", () => {
    const file = pidFile();
    writePidFile(file, { pid: 100, now: T0 });
    removePidFile(file, 999);
    expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(100);
    removePidFile(file, 100);
    expect(readPidFile(file)).toBeNull();
  });

  it("gives a fresh start its grace period", () => {
    const record = { pid: 1, serverPid: null, startedAt: T0 };
    expect(isStarting(null, T0.getTime())).toBe(false);
    expect(isStarting(record, T0.getTime() + STARTUP_GRACE_MS - 1)).toBe(true);
    expect(isStarting(record, T0.getTime() + STARTUP_GRACE_MS)).toBe(false);
  });
});

describe("restart plan", () => {
  it("on Windows kills both recorded trees before ending and running the task", () => {
    const steps = restartPlan("win32", { pid: 100, serverPid: 200, startedAt: T0 });
    expect(steps).toEqual([
      { command: "taskkill.exe", args: ["/PID", "100", "/T", "/F"] },
      { command: "taskkill.exe", args: ["/PID", "200", "/T", "/F"] },
      { command: "schtasks.exe", args: ["/End", "/TN", "BarbeariaWeb"] },
      { command: "schtasks.exe", args: ["/Run", "/TN", "BarbeariaWeb"] },
    ]);
  });

  it("kills nothing without a valid record", () => {
    expect(restartPlan("win32", null).map((step) => step.command)).toEqual(["schtasks.exe", "schtasks.exe"]);
    expect(restartPlan("win32", { pid: null, serverPid: null, startedAt: T0 }).map((step) => step.command)).toEqual(["schtasks.exe", "schtasks.exe"]);
  });

  it("on Linux leaves it to systemd", () => {
    expect(restartPlan("linux", { pid: 100, serverPid: 200, startedAt: T0 })).toEqual([
      { command: "systemctl", args: ["restart", "barbearia-web.service"] },
    ]);
  });
});
