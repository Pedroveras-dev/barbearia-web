import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import pg from "pg";

import { binPath, databaseEnv, databaseUrl, resolveLayout } from "./lib/layout.mjs";
import { loadAppEnv } from "./lib/env-file.mjs";
import { assertManifest, sha256File, stampOf } from "./lib/backup-files.mjs";
import { createBackup, readManifest } from "./backup.mjs";
import { missingBinaries } from "./postgres.mjs";

/**
 * Restore of a logical backup, always after checking its manifest/checksum.
 * The application service must be stopped: `--clean` replaces schema objects.
 *
 *   node tools/restore.mjs --file <dump> --verify       # safe: restores into a throwaway database
 *   node tools/restore.mjs --file <dump> --yes          # real restore, safety backup first
 *   node tools/restore.mjs --latest --verify
 *   node tools/restore.mjs --list
 */
function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

function has(name) {
  return process.argv.includes(`--${name}`);
}

const isLocalHost = (host) => ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host);

function urlFor(layout, database) {
  return databaseUrl(layout).replace(/\/[^/]+$/, `/${encodeURIComponent(database)}`);
}

function adminUrl(layout) {
  return urlFor(layout, "postgres");
}

async function withClient(connectionString, fn) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

function runPgRestore(layout, dumpPath, database, extraArgs = []) {
  const result = spawnSync(
    binPath(layout, "pg_restore"),
    [
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
      "--host",
      layout.db.host,
      "--port",
      String(layout.db.port),
      "--username",
      layout.db.user,
      "--dbname",
      database,
      ...extraArgs,
      dumpPath,
    ],
    { stdio: "inherit", windowsHide: true, env: databaseEnv(layout) },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`pg_restore falhou (código ${result.status})`);
}

async function assertMatchesManifest(layout, dumpPath, { allowOtherDatabase = false } = {}) {
  if (!existsSync(dumpPath)) throw new Error(`Backup não encontrado: ${dumpPath}`);
  const manifest = assertManifest(readManifest(dumpPath));
  const size = statSync(dumpPath).size;
  if (size !== manifest.size) throw new Error(`Tamanho não confere (${size} != ${manifest.size})`);
  const sha256 = await sha256File(dumpPath);
  if (sha256 !== manifest.sha256) throw new Error("Checksum não confere; backup corrompido ou alterado");
  if (!allowOtherDatabase && manifest.database !== layout.db.database) {
    throw new Error(`Backup do banco "${manifest.database}", mas a instalação usa "${layout.db.database}" (use --allow-other-database)`);
  }
  return manifest;
}

export async function verifyBackup(layout, dumpPath, options = {}) {
  const missing = missingBinaries(layout, ["pg_restore"]);
  if (missing.length > 0) throw new Error(`pg_restore ausente em ${layout.postgresBinDir}`);
  const manifest = await assertMatchesManifest(layout, dumpPath, options);

  const name = `verify_${randomBytes(4).toString("hex")}`;
  await withClient(adminUrl(layout), (client) => client.query(`CREATE DATABASE "${name}"`));
  try {
    runPgRestore(layout, dumpPath, name);
    const counts = await withClient(urlFor(layout, name), async (client) => {
      const shops = await client.query("SELECT count(*)::int AS value FROM shops");
      const migrations = await client.query("SELECT count(*)::int AS value FROM drizzle.__drizzle_migrations");
      const users = await client.query("SELECT count(*)::int AS value FROM users");
      return { shops: shops.rows[0].value, migrations: migrations.rows[0].value, users: users.rows[0].value };
    });
    return { verified: true, database: name, manifest, counts };
  } finally {
    await withClient(adminUrl(layout), (client) => client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)).catch(() => {});
  }
}

export async function restoreBackup(layout, dumpPath, options = {}) {
  const missing = missingBinaries(layout, ["pg_restore", "pg_dump"]);
  if (missing.length > 0) throw new Error(`Binários ausentes em ${layout.postgresBinDir}: ${missing.join(", ")}`);
  if (!options.allowRemote && !isLocalHost(layout.db.host)) {
    throw new Error("Restauração recusada: banco não é local (use --allow-remote)");
  }
  const manifest = await assertMatchesManifest(layout, dumpPath, { allowOtherDatabase: options.allowOtherDatabase });

  const safety = options.safety === false ? null : await createBackup(layout, { label: "pre-restore", keep: options.keep ?? 30 });
  runPgRestore(layout, dumpPath, layout.db.database, ["--clean", "--if-exists", "--single-transaction"]);
  return { restored: true, database: layout.db.database, manifest, safetyBackup: safety?.dump ?? null };
}

function listBackups(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".dump"))
    .flatMap((name) => {
      const when = stampOf(name);
      if (!when) return [];
      return [{ name, when: when.toISOString(), size: statSync(join(dir, name)).size }];
    })
    .sort((a, b) => b.when.localeCompare(a.when));
}

async function main() {
  const bootstrap = resolveLayout();
  loadAppEnv(bootstrap.dataDir);
  const layout = resolveLayout();
  if (has("list")) {
    return console.log(JSON.stringify(listBackups(arg("dir", layout.backupDir)), null, 2));
  }

  const file = has("latest")
    ? (() => {
        const latest = listBackups(arg("dir", layout.backupDir))[0];
        if (!latest) throw new Error("Nenhum backup encontrado");
        return join(arg("dir", layout.backupDir), latest.name);
      })()
    : arg("file", undefined);
  if (!file) throw new Error("Informe --file <backup.dump> ou --latest");

  if (has("verify")) {
    const result = await verifyBackup(layout, file, { allowOtherDatabase: has("allow-other-database") });
    return console.log(JSON.stringify(result, null, 2));
  }

  if (!has("yes")) {
    throw new Error("Restauração real exige --yes (e o serviço parado). Para testar, use --verify.");
  }
  const result = await restoreBackup(layout, file, {
    safety: !has("no-safety"),
    allowRemote: has("allow-remote"),
    allowOtherDatabase: has("allow-other-database"),
    keep: Number(arg("keep", "30")),
  });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
