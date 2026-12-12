import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { uptime } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { isStarting, pidFilePath, readPidFile, restartPlan } from "./lib/app-process.mjs";
import { loadAppEnv } from "./lib/env-file.mjs";
import { resolveLayout } from "./lib/layout.mjs";

/**
 * Watchdog of the installation, run every 5 minutes by the OS scheduler:
 * asks the local health endpoint and, if it does not answer with 200, restarts
 * the app (Task Scheduler on Windows, systemd on Linux). A start still inside
 * its grace period (database, migrations, server) is left alone.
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

/** On Windows, a recorded pid is only killed while it still belongs to node.exe. */
function isNodeProcess(pid) {
  if (process.platform !== "win32") return true;
  const result = spawnSync("tasklist.exe", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { windowsHide: true, encoding: "utf8" });
  return result.status === 0 && /^"node(\.exe)?"/i.test(result.stdout.trim());
}

/**
 * Status of `/api/health`, or 0 without an answer. Two details matter, both
 * seen on a real installation: the app listens on `localhost`, which Windows
 * may bind to `::1` only (so `127.0.0.1` gets no answer), and the endpoint is
 * served on the platform host only (any other Host is a 404). `fetch` cannot
 * set Host, hence `http.get`.
 */
function checkHealth(port, rootDomain) {
  return new Promise((resolve) => {
    const request = get(
      { hostname: "localhost", port, path: "/api/health", headers: { host: rootDomain }, timeout: 5_000 },
      (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      },
    );
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(0));
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const port = Number(process.env.PORT ?? process.env.APP_PORT ?? "3000");
  const rootDomain = process.env.PLATFORM_ROOT_DOMAIN;
  if (!rootDomain) {
    log("PLATFORM_ROOT_DOMAIN ausente em app.env; nada verificado");
    process.exitCode = 1;
    return;
  }
  if (!acquireLock()) {
    log("outra verificação em andamento; ignorando esta execução");
    return;
  }
  try {
    const status = await checkHealth(port, rootDomain);
    if (status === 200) {
      log("saudável (200)");
      return;
    }
    const reason = status === 0 ? "sem resposta" : `status ${status}`;
    const record = readPidFile(pidFilePath(layout.dataDir), { uptimeSeconds: uptime() });
    if (isStarting(record)) {
      log(`${reason}; aplicação iniciando desde ${record.startedAt.toISOString()}, aguardando`);
      return;
    }
    const alive = record && {
      ...record,
      pid: isNodeProcess(record.pid) ? record.pid : null,
      serverPid: record.serverPid && isNodeProcess(record.serverPid) ? record.serverPid : null,
    };
    const steps = restartPlan(process.platform, alive);
    if (dryRun) {
      log(`[dry-run] ${reason}; reiniciaria: ${steps.map((step) => `${step.command} ${step.args.join(" ")}`).join("; ")}`);
      return;
    }
    log(`${reason}; reiniciando`);
    for (const step of steps) {
      const result = spawnSync(step.command, step.args, { windowsHide: true, stdio: "ignore" });
      if (result.error) log(`falha em ${step.command}: ${result.error.message}`);
      // Ending a task that is not running exits non-zero; only the final run matters.
      else if (result.status !== 0) log(`${step.command} ${step.args[0]} saiu com ${result.status}`);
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
