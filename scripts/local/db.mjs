import { loadAppEnv } from "./lib/env-file.mjs";
import { resolveLayout } from "./lib/layout.mjs";
import {
  ensureCluster,
  initCluster,
  isInitialized,
  isRunning,
  missingBinaries,
  startCluster,
  stopCluster,
  writeAppEnv,
} from "./postgres.mjs";

/**
 * Local database bootstrap, used by the installer and by the OS service:
 *
 *   node tools/db.mjs ensure     # init + start + database + migrations
 *   node tools/db.mjs init|start|stop|status|migrate|env
 */
async function main() {
  const bootstrap = resolveLayout();
  loadAppEnv(bootstrap.dataDir);
  const layout = resolveLayout();
  const command = process.argv[2] ?? "ensure";

  const missing = missingBinaries(layout);
  if (missing.length > 0 && command !== "status") {
    throw new Error(`Binários do PostgreSQL ausentes em ${layout.postgresBinDir}: ${missing.join(", ")}`);
  }

  if (command === "init") return console.log(JSON.stringify(initCluster(layout)));
  if (command === "start") return console.log(JSON.stringify(startCluster(layout)));
  if (command === "stop") return console.log(JSON.stringify(stopCluster(layout)));
  if (command === "status") {
    return console.log(JSON.stringify({ initialized: isInitialized(layout), running: isRunning(layout), dir: layout.dbDir }));
  }
  if (command === "env") return console.log(writeAppEnv(layout));
  if (command === "migrate") {
    const { migrate } = await import("./migrate.mjs");
    const { databaseUrl } = await import("./lib/layout.mjs");
    return console.log(JSON.stringify(await migrate({ databaseUrl: databaseUrl(layout), migrationsDir: layout.migrationsDir })));
  }
  if (command === "ensure") {
    const result = await ensureCluster(layout);
    const envPath = writeAppEnv(layout);
    return console.log(JSON.stringify({ ...result, envPath }));
  }
  throw new Error(`Comando desconhecido: ${command}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
