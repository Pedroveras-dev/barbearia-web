import { spawnSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import pg from "pg";

import { binPath, databaseEnv, databaseUrl, ensureDir, ensurePassword, ensureSecret } from "./lib/layout.mjs";
import { migrate } from "./migrate.mjs";

/**
 * Portable PostgreSQL cluster of one installation. No Docker, no system-wide
 * service: the binaries live under `runtime/postgres/bin` and the cluster under
 * `data/postgres`. Everything is bound to 127.0.0.1.
 */

function run(bin, args, options = {}) {
  const result = spawnSync(bin, args, { stdio: "inherit", windowsHide: true, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${bin} falhou (código ${result.status})`);
  return result;
}

function quiet(bin, args, options = {}) {
  return spawnSync(bin, args, { stdio: "ignore", windowsHide: true, ...options }).status === 0;
}

export function isInitialized(layout) {
  return existsSync(join(layout.dbDir, "PG_VERSION"));
}

export function isRunning(layout) {
  return quiet(binPath(layout, "pg_ctl"), ["status", "-D", layout.dbDir]);
}

export function initCluster(layout) {
  if (isInitialized(layout)) return { created: false, dir: layout.dbDir };
  ensureDir(layout.dbDir);
  ensureDir(layout.logDir);
  const password = ensurePassword(layout.passwordFile);
  const pwfile = join(layout.dataDir, `.pg-password-${process.pid}.tmp`);
  writeFileSync(pwfile, password, { encoding: "utf8", mode: 0o600 });
  try {
    run(binPath(layout, "initdb"), [
      "-D",
      layout.dbDir,
      "-U",
      layout.db.user,
      "--pwfile",
      pwfile,
      "--auth-host=scram-sha-256",
      "--auth-local=scram-sha-256",
      "--encoding=UTF8",
      "--locale=C",
      "--no-instructions",
    ]);
  } finally {
    rmSync(pwfile, { force: true });
  }
  return { created: true, dir: layout.dbDir };
}

export function startCluster(layout) {
  if (!isInitialized(layout)) throw new Error("Cluster não inicializado; rode `init` antes");
  if (isRunning(layout)) return { started: false, alreadyRunning: true };
  ensureDir(layout.logDir);
  const logFile = join(layout.logDir, "postgres.log");
  // `pg_ctl start` leaves the server running; inheriting the caller's stdio
  // keeps the pipe open forever (seen on Windows), so the server gets NUL/DEVNULL.
  const result = spawnSync(
    binPath(layout, "pg_ctl"),
    ["start", "-D", layout.dbDir, "-l", logFile, "-o", `-p ${layout.db.port} -h ${layout.db.host}`, "-w", "-t", "60"],
    { stdio: "ignore", windowsHide: true, env: databaseEnv(layout) },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`pg_ctl start falhou (código ${result.status}); veja ${logFile}`);
  return { started: true, port: layout.db.port, logFile };
}

export function stopCluster(layout) {
  if (!isInitialized(layout)) return { stopped: false, reason: "not_initialized" };
  if (!isRunning(layout)) return { stopped: false, reason: "not_running" };
  run(binPath(layout, "pg_ctl"), ["stop", "-D", layout.dbDir, "-m", "fast", "-w", "-t", "60"]);
  return { stopped: true };
}

export async function waitReady(layout, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  const adminUrl = databaseUrl(layout).replace(/\/[^/]+$/, "/postgres");
  while (Date.now() < deadline) {
    const client = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 1_000 });
    try {
      await client.connect();
      await client.query("SELECT 1");
      return;
    } catch {
      // not ready yet
    } finally {
      await client.end().catch(() => {});
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("PostgreSQL não respondeu dentro do tempo esperado");
}

export async function ensureDatabase(layout) {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(layout.db.database)) throw new Error("Nome de banco inválido");
  const client = new pg.Client({
    connectionString: databaseUrl(layout).replace(/\/[^/]+$/, "/postgres"),
  });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [layout.db.database]);
    if (found.rowCount === 0) {
      await client.query(`CREATE DATABASE "${layout.db.database}"`);
      return { created: true, database: layout.db.database };
    }
    return { created: false, database: layout.db.database };
  } finally {
    await client.end();
  }
}

/** init (if needed) + start (if needed) + create database + migrations. */
export async function ensureCluster(layout, { log = console.log } = {}) {
  const init = initCluster(layout);
  const start = startCluster(layout);
  await waitReady(layout);
  const database = await ensureDatabase(layout);
  const result = await migrate({ databaseUrl: databaseUrl(layout), migrationsDir: layout.migrationsDir, log });
  return { init, start, database, migrations: result };
}

export function writeAppEnv(layout, extra = {}) {
  const rootDomain = process.env.PLATFORM_ROOT_DOMAIN;
  if (!rootDomain) throw new Error("PLATFORM_ROOT_DOMAIN não definido (domínio raiz do túnel)");
  ensureDir(layout.dataDir);
  ensureDir(layout.logDir);
  ensureDir(join(layout.dataDir, "media"));
  const healthToken = ensureSecret(join(layout.dataDir, "secrets", "health-token"), 24);
  const mediaSecret = ensureSecret(join(layout.dataDir, "secrets", "media-signing-secret"), 32);
  const licensePublicKey = process.env.LICENSE_PUBLIC_KEY?.trim();
  const lines = [
    "# Gerado por tools/db.mjs — não edite à mão; use as variáveis do instalador.",
    "NODE_ENV=production",
    `DATABASE_URL=${databaseUrl(layout)}`,
    `PLATFORM_ROOT_DOMAIN=${rootDomain}`,
    `LICENSE_FILE=${layout.licenseFile}`,
    // `localhost`, not `127.0.0.1`: with the IP the tenant rewrite answers 404
    // (Next 16.4.6 compares the rewrite origin with the listening address), and
    // the shop pages never render. Both are loopback; nothing is exposed.
    `HOSTNAME=localhost`,
    `PORT=${process.env.APP_PORT ?? process.env.PORT ?? "3000"}`,
    `BACKUP_DIR=${layout.backupDir}`,
    `BARBEARIA_APP_DIR=${layout.appDir}`,
    `BARBEARIA_DATA_DIR=${layout.dataDir}`,
    `MIGRATIONS_DIR=${layout.migrationsDir}`,
    `POSTGRES_BIN_DIR=${layout.postgresBinDir}`,
    `POSTGRES_DATA_DIR=${layout.dbDir}`,
    `POSTGRES_PORT=${layout.db.port}`,
    "MEDIA_STORAGE=local",
    `MEDIA_LOCAL_DIR=${join(layout.dataDir, "media")}`,
    `MEDIA_LOCAL_SIGNING_SECRET=${mediaSecret}`,
    `HEALTH_TOKEN=${healthToken}`,
    ...(process.env.APP_VERSION ? [`APP_VERSION=${process.env.APP_VERSION}`] : []),
    ...(licensePublicKey ? [`LICENSE_PUBLIC_KEY=${licensePublicKey}`] : []),
    ...Object.entries(extra).map(([key, value]) => `${key}=${value}`),
  ];
  const path = join(layout.dataDir, "app.env");
  writeFileSync(path, `${lines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
  return path;
}

/** Binaries missing from the runtime folder, limited to the ones the caller needs. */
export function missingBinaries(layout, required = ["initdb", "pg_ctl", "postgres"]) {
  return required.filter((name) => !existsSync(binPath(layout, name)));
}
