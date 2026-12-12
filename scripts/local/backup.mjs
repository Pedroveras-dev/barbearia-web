import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { loadAppEnv } from "./lib/env-file.mjs";
import { binPath, databaseEnv, ensureDir, resolveLayout } from "./lib/layout.mjs";
import {
  assertManifest,
  backupName,
  manifestName,
  newManifest,
  selectForDeletion,
  sha256File,
} from "./lib/backup-files.mjs";
import { missingBinaries } from "./postgres.mjs";

/**
 * Logical backup with `pg_dump` (custom format) + a JSON manifest carrying the
 * SHA-256. Restore is only accepted when the dump matches its manifest.
 *
 *   node tools/backup.mjs [--out <dir>] [--keep 30] [--label manual]
 */
function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

export function runPgDump(layout, file, extraArgs = []) {
  const result = spawnSync(
    binPath(layout, "pg_dump"),
    [
      "--format=custom",
      "--compress=9",
      "--no-owner",
      "--no-privileges",
      "--file",
      file,
      "--host",
      layout.db.host,
      "--port",
      String(layout.db.port),
      "--username",
      layout.db.user,
      "--dbname",
      layout.db.database,
      ...extraArgs,
    ],
    { stdio: "inherit", windowsHide: true, env: databaseEnv(layout) },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`pg_dump falhou (código ${result.status})`);
}

export function migrationsInfo(layout) {
  try {
    const journal = JSON.parse(readFileSync(join(layout.migrationsDir, "meta", "_journal.json"), "utf8"));
    const entries = journal.entries ?? [];
    return { total: entries.length, last: entries.at(-1)?.tag ?? null };
  } catch {
    return null;
  }
}

export async function createBackup(layout, options = {}) {
  const missing = missingBinaries(layout, ["pg_dump"]);
  if (missing.length > 0) throw new Error(`pg_dump ausente em ${layout.postgresBinDir}`);

  const outDir = ensureDir(options.outDir ?? layout.backupDir);
  const keep = options.keep ?? 30;
  const createdAt = options.now ?? new Date();
  const dumpName = backupName(createdAt);
  const finalPath = join(outDir, dumpName);
  const partialPath = `${finalPath}.partial`;

  try {
    if (existsSync(partialPath)) rmSync(partialPath, { force: true });
    runPgDump(layout, partialPath, options.extraArgs);
    renameSync(partialPath, finalPath);

    const size = statSync(finalPath).size;
    const sha256 = await sha256File(finalPath);
    const manifest = newManifest({
      createdAt,
      database: layout.db.database,
      size,
      sha256,
      migrations: migrationsInfo(layout),
      appVersion: process.env.APP_VERSION ?? null,
      label: options.label,
    });
    writeFileSync(join(outDir, manifestName(dumpName)), `${JSON.stringify(manifest, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });

    const names = readdirSync(outDir).filter((name) => name.endsWith(".dump"));
    const removed = [];
    for (const name of selectForDeletion(names, { keep })) {
      rmSync(join(outDir, name), { force: true });
      rmSync(join(outDir, manifestName(name)), { force: true });
      removed.push(name);
    }
    return { dump: finalPath, manifest, removed };
  } finally {
    rmSync(partialPath, { force: true });
  }
}

/** Reads and structurally checks the manifest of a dump (throws if missing/invalid). */
export function readManifest(dumpPath) {
  const path = manifestName(dumpPath);
  if (!existsSync(path)) throw new Error(`Manifesto não encontrado: ${path}`);
  return assertManifest(JSON.parse(readFileSync(path, "utf8")));
}

async function main() {
  const bootstrap = resolveLayout();
  loadAppEnv(bootstrap.dataDir);
  const layout = resolveLayout();
  const outDir = arg("out", layout.backupDir);
  const keep = Number(arg("keep", "30"));
  const label = arg("label", undefined);
  const result = await createBackup(layout, { outDir, keep, label });
  console.log(JSON.stringify({ dump: result.dump, size: result.manifest.size, sha256: result.manifest.sha256, removed: result.removed }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
