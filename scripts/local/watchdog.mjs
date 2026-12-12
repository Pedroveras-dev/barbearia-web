import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { loadAppEnv } from "./lib/env-file.mjs";
import { TASK_NAMES } from "./lib/service-plan.mjs";
import { resolveLayout } from "./lib/layout.mjs";

/**
 * Watchdog of the installation, run every 5 minutes by the OS scheduler:
 * asks the local health endpoint and, if it does not answer with 200, restarts
 * the app (Task Scheduler on Windows, systemd on Linux).
 *
 *   node tools/watchdog.mjs [--dry-run]
 *
 * A lock file avoids two runs overlapping when one takes longer than the
 * schedule. Everything is appended to `data/logs/watchdog.log` (no personal
 * data: only the outcome and the HTTP status).
 */

const bootstrap = resolveLayout();
loadAppEnv(bootstrap.dataDir);
const layout = resolveLayout();
const lockFile = join(layout.dataDir, "watchdog.lock");
const logFile = join(layout.logDir, "watchdog.log");
const LOCK_STALE_MS = 10 * 60_000;

function log(message) {
  mkdirSync(layout.logDir, { recursive: true });
  appendFileSync(logFile, `${new Date().toISOString()} ${message}\n`, "utf8");
}

function acquireLock() {
  if (existsSync(lockFile)) {
    const age = Date.now() - statSync(lockFile).mtimeMs;
    if (age < LOCK_STALE_MS) return false;
    rmSync(lockFile, { force: true });
  }
  mkdirSync(layout.dataDir, { recursive: true });
  writeFileSync(lockFile, String(process.pid), { encoding: "utf8" });
  return true;
}

function releaseLock() {
  rmSync(lockFile, { force: true });
}

export function restartCommands(platform = process.platform) {
  if (platform === "win32") {
    return [
      { command: "schtasks.exe", args: ["/End", "/TN", TASK_NAMES.app] },
      { command: "schtasks.exe", args: ["/Run", "/TN", TASK_NAMES.app] },
    ];
  }
  return [{ command: "systemctl", args: ["restart", "barbearia-web.service"] }];
}

async function checkHealth(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(5_000) });
    return response.status;
  } catch {
    return 0;
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const port = Number(process.env.PORT ?? process.env.APP_PORT ?? "3000");
  if (!acquireLock()) {
    log("outra verificação em andamento; ignorando esta execução");
    return;
  }
  try {
    const status = await checkHealth(port);
    if (status === 200) {
      log("saudável (200)");
      return;
    }
    const reason = status === 0 ? "sem resposta" : `status ${status}`;
    if (dryRun) {
      log(`[dry-run] ${reason}; reiniciaria o serviço`);
      return;
    }
    log(`${reason}; reiniciando`);
    for (const step of restartCommands()) {
      const result = spawnSync(step.command, step.args, { windowsHide: true, stdio: "ignore" });
      if (result.error) log(`falha em ${step.command}: ${result.error.message}`);
      else if (result.status !== 0) log(`${step.command} saiu com ${result.status}`);
    }
  } finally {
    releaseLock();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    log(`erro inesperado: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
