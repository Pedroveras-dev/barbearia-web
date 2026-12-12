import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Layout of an on-premise installation (one shop per machine).
 *
 *   <home>/
 *     server.js, .next/, node_modules/   application (standalone build)
 *     drizzle/                            migrations
 *     tools/                              these local tools
 *     data/
 *       postgres/                         database cluster
 *       secrets/postgres-password
 *       backups/                          dumps + manifests
 *       logs/
 *       license.json
 *
 * Every path can be overridden by an environment variable, which is what the
 * installers and the service unit use.
 */
export function defaultAppDir() {
  // Source tree: scripts/local/lib -> repo root (three levels).
  // Packaged:    tools/lib        -> app root  (two levels).
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [resolve(here, "..", ".."), resolve(here, "..", "..", "..")];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, "server.js")) || existsSync(join(candidate, "package.json"))) return candidate;
  }
  return candidates[1];
}

function parseDatabaseUrl(value) {
  if (!value) return null;
  const url = new URL(value);
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error("DATABASE_URL must be postgres://");
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
  };
}

export function resolveLayout(env = process.env) {
  const home = resolve(env.BARBEARIA_HOME ?? defaultAppDir());
  const dataDir = resolve(env.BARBEARIA_DATA_DIR ?? join(home, "data"));
  const appDir = resolve(env.BARBEARIA_APP_DIR ?? home);
  const dbUrl = parseDatabaseUrl(env.DATABASE_URL);
  const passwordFile = resolve(env.POSTGRES_PASSWORD_FILE ?? join(dataDir, "secrets", "postgres-password"));

  const db =
    dbUrl ??
    {
      host: env.POSTGRES_HOST ?? "127.0.0.1",
      port: Number(env.POSTGRES_PORT ?? 54329),
      user: env.POSTGRES_USER ?? "barbearia",
      password: null,
      database: env.POSTGRES_DB ?? "barbearia",
    };

  return {
    home,
    appDir,
    dataDir,
    dbDir: resolve(env.POSTGRES_DATA_DIR ?? join(dataDir, "postgres")),
    backupDir: resolve(env.BACKUP_DIR ?? join(dataDir, "backups")),
    logDir: resolve(env.LOG_DIR ?? join(dataDir, "logs")),
    licenseFile: resolve(env.LICENSE_FILE ?? join(dataDir, "license.json")),
    passwordFile,
    migrationsDir: resolve(env.MIGRATIONS_DIR ?? join(appDir, "drizzle")),
    postgresBinDir: resolve(env.POSTGRES_BIN_DIR ?? join(home, "runtime", "postgres", "bin")),
    db,
  };
}

/** The password of the local cluster, created on first `init`. */
export function ensurePassword(file) {
  return ensureSecret(file, 24, 16);
}

/** A random secret kept on disk, created once (password, signing key, token). */
export function ensureSecret(file, bytes = 32, minLength = 24) {
  if (existsSync(file)) {
    const value = readFileSync(file, "utf8").trim();
    if (value.length >= minLength) return value;
    throw new Error(`Arquivo de segredo inválido: ${file}`);
  }
  mkdirSync(dirname(file), { recursive: true });
  const value = randomBytes(bytes).toString("hex");
  writeFileSync(file, `${value}\n`, { encoding: "utf8", mode: 0o600 });
  return value;
}

export function databaseUrl(layout) {
  const password = layout.db.password ?? ensurePassword(layout.passwordFile);
  const user = encodeURIComponent(layout.db.user);
  const auth = password ? `${user}:${encodeURIComponent(password)}` : user;
  return `postgres://${auth}@${layout.db.host}:${layout.db.port}/${encodeURIComponent(layout.db.database)}`;
}

/** Environment for libpq tools: never pass the password as a command-line argument. */
export function databaseEnv(layout, extra = {}) {
  const password = layout.db.password ?? ensurePassword(layout.passwordFile);
  return { ...process.env, PGPASSWORD: password, ...extra };
}

export function binPath(layout, name) {
  return join(layout.postgresBinDir, process.platform === "win32" ? `${name}.exe` : name);
}

export function ensureDir(path) {
  mkdirSync(path, { recursive: true });
  return path;
}
