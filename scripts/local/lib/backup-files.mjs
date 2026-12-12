import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

/** Pure helpers of the backup flow; testable without PostgreSQL binaries. */

export const BACKUP_PREFIX = "barbearia-";
export const BACKUP_EXTENSION = ".dump";
export const MANIFEST_EXTENSION = ".json";
export const MANIFEST_FORMAT = 1;

/** `2026-12-12T17:05:25.718Z` -> `2026-12-12T17-05-25-718Z` (safe on FAT/NTFS and in URLs). */
export function backupStamp(date) {
  return date.toISOString().replace(/[:.]/g, "-");
}

export function backupName(date) {
  return `${BACKUP_PREFIX}${backupStamp(date)}${BACKUP_EXTENSION}`;
}

export function manifestName(dumpName) {
  return `${dumpName}${MANIFEST_EXTENSION}`;
}

const NAME_PATTERN = /^barbearia-(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.dump$/;

/** Instant encoded in a dump name, or null for a foreign file (never deleted). */
export function stampOf(name) {
  const match = NAME_PATTERN.exec(name);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, millis] = match;
  const time = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}.${millis}Z`);
  return Number.isFinite(time) ? new Date(time) : null;
}

/**
 * Dump names to delete, newest kept. Foreign names are ignored, and the newest
 * dump is never selected, even with `keep = 0`.
 */
export function selectForDeletion(names, { keep }) {
  if (!Number.isInteger(keep) || keep < 0) throw new Error("keep must be a non-negative integer");
  const dated = names.flatMap((name) => {
    const when = stampOf(name);
    return when ? [{ name, when }] : [];
  });
  dated.sort((a, b) => b.when.getTime() - a.when.getTime());
  const safeKeep = Math.max(1, keep);
  return dated.slice(safeKeep).map((item) => item.name);
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

/** Structural validation of a manifest before a restore trusts it. */
export function assertManifest(value) {
  if (!value || typeof value !== "object") throw new Error("Manifesto inválido");
  const manifest = value;
  if (manifest.format !== MANIFEST_FORMAT) throw new Error("Versão de manifesto não suportada");
  if (typeof manifest.createdAt !== "string" || !Number.isFinite(Date.parse(manifest.createdAt))) {
    throw new Error("Manifesto sem data válida");
  }
  if (typeof manifest.database !== "string" || manifest.database.length === 0) throw new Error("Manifesto sem banco");
  if (!Number.isInteger(manifest.size) || manifest.size <= 0) throw new Error("Manifesto com tamanho inválido");
  if (typeof manifest.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(manifest.sha256)) {
    throw new Error("Manifesto com checksum inválido");
  }
  return manifest;
}

export function newManifest({ createdAt, database, size, sha256, migrations, appVersion, label }) {
  return {
    format: MANIFEST_FORMAT,
    createdAt: createdAt.toISOString(),
    database,
    size,
    sha256,
    migrations: migrations ?? null,
    appVersion: appVersion ?? null,
    ...(label ? { label } : {}),
    tool: "barbearia-backup/1",
  };
}
