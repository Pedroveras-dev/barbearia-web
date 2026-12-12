import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { TASK_NAMES } from "./service-plan.mjs";

/**
 * Record of the running app (`data/app.pid`), written by tools/start.mjs and
 * read by the watchdog. Pure helpers, tested without a server.
 *
 * Why it exists: on Windows `schtasks /End` stops only the task's own process
 * (start.mjs), which can leave the Next server it spawned alive and holding
 * the port, so the next `/Run` would fail with the port in use. The watchdog
 * kills both process trees by pid first. It also lets the watchdog leave an
 * app alone while it is still starting (PostgreSQL + migrations + server).
 */

/** Time a fresh start gets before the watchdog may restart it. */
export const STARTUP_GRACE_MS = 3 * 60_000;

export const pidFilePath = (dataDir) => join(dataDir, "app.pid");

const isPid = (value) => Number.isInteger(value) && value > 0;

/**
 * @param {string} file
 * @param {{ pid?: number, serverPid?: number | null, now?: Date }} [options]
 */
export function writePidFile(file, { pid = process.pid, serverPid = null, now = new Date() } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ pid, serverPid, startedAt: now.toISOString() })}\n`, "utf8");
}

/**
 * The record, or null when the file is missing, malformed or from before the last boot.
 * @param {string} file
 * @param {{ now?: number, uptimeSeconds?: number | null }} [options]
 */
export function readPidFile(file, { now = Date.now(), uptimeSeconds = null } = {}) {
  if (!existsSync(file)) return null;
  let record;
  try {
    record = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  const startedAt = Date.parse(record?.startedAt ?? "");
  if (!isPid(record?.pid) || !Number.isFinite(startedAt)) return null;
  // A file left by a previous boot names pids the system may have reused for
  // other programs: never act on it.
  if (uptimeSeconds !== null && startedAt < now - uptimeSeconds * 1000) return null;
  return { pid: record.pid, serverPid: isPid(record.serverPid) ? record.serverPid : null, startedAt: new Date(startedAt) };
}

/** Removes the record only if it is still this process's own. */
export function removePidFile(file, pid = process.pid) {
  if (!existsSync(file)) return;
  try {
    if (JSON.parse(readFileSync(file, "utf8"))?.pid !== pid) return;
  } catch {
    return;
  }
  rmSync(file, { force: true });
}

export function isStarting(record, now = Date.now(), graceMs = STARTUP_GRACE_MS) {
  return record !== null && now - record.startedAt.getTime() < graceMs;
}

/**
 * Commands that restart the app. On Windows the recorded trees are killed
 * before the task is ended and run again; on Linux systemd stops the whole
 * control group itself.
 */
export function restartPlan(platform, record) {
  if (platform !== "win32") return [{ command: "systemctl", args: ["restart", "barbearia-web.service"] }];
  const kills = [record?.pid, record?.serverPid]
    .filter(isPid)
    .map((pid) => ({ command: "taskkill.exe", args: ["/PID", String(pid), "/T", "/F"] }));
  return [
    ...kills,
    { command: "schtasks.exe", args: ["/End", "/TN", TASK_NAMES.app] },
    { command: "schtasks.exe", args: ["/Run", "/TN", TASK_NAMES.app] },
  ];
}
