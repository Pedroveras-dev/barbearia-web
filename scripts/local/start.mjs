import { spawn } from "node:child_process";
import { join } from "node:path";

import { pidFilePath, removePidFile, writePidFile } from "./lib/app-process.mjs";
import { loadAppEnv } from "./lib/env-file.mjs";
import { resolveLayout } from "./lib/layout.mjs";
import { ensureCluster } from "./postgres.mjs";

/**
 * Entry point of the OS service/task: loads the installation environment,
 * makes sure PostgreSQL is initialized, running and migrated, then runs the
 * built Next server as a child. When the child exits, so does this process —
 * systemd (`Restart=always`) or the watchdog brings everything back.
 *
 * `data/app.pid` records both pids while running, so the watchdog can stop
 * the server too (Windows ends only this process when the task is ended) and
 * leaves a start in progress alone.
 *
 *   node tools/start.mjs
 */
const bootstrap = resolveLayout();
if (!loadAppEnv(bootstrap.dataDir)) {
  console.error(`app.env não encontrado em ${bootstrap.dataDir}; rode o instalador antes.`);
  process.exit(1);
}
const layout = resolveLayout();
const pidFile = pidFilePath(layout.dataDir);
const startedAt = new Date();

writePidFile(pidFile, { now: startedAt });
process.on("exit", () => removePidFile(pidFile));

try {
  const result = await ensureCluster(layout, { log: (line) => console.log(line) });
  console.log(
    `PostgreSQL pronto (porta ${layout.db.port}); migrações aplicadas nesta execução: ${result.migrations.applied}/${result.migrations.total}`,
  );
} catch (error) {
  console.error(`Falha ao preparar o banco: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

const server = spawn(process.execPath, [join(layout.appDir, "server.js")], {
  stdio: "inherit",
  env: process.env,
  windowsHide: true,
});
if (server.pid) writePidFile(pidFile, { serverPid: server.pid, now: startedAt });

let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  server.kill(signal);
  // A hung server must not block the stop forever.
  setTimeout(() => server.kill("SIGKILL"), 15_000).unref();
}

for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stop(signal));

server.on("error", (error) => {
  console.error(`Não foi possível iniciar o servidor: ${error.message}`);
  process.exit(1);
});

server.on("exit", (code, signal) => {
  if (signal) console.error(`Servidor encerrado pelo sinal ${signal}`);
  process.exit(code ?? 1);
});
