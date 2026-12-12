import "server-only";

import { readFile, readdir, stat, statfs } from "node:fs/promises";
import { join, resolve } from "node:path";

import { sql } from "drizzle-orm";

import packageJson from "../../../package.json";
import { getDb } from "@/server/db/client";
import { getLicenseStatus } from "@/server/license";

import {
  backupsCheck,
  buildReport,
  databaseCheck,
  diskCheck,
  licenseCheck,
  type Check,
  type HealthReport,
} from "./report";

/**
 * Collects the real state of the machine: database (latency, migrations),
 * licence, free space on the data volume and the newest backup. Every probe
 * catches its own errors, so a broken part never hides the others — which is
 * exactly what a support call needs.
 */

const PROBE_TIMEOUT_MS = 3_000;

function appDir(): string {
  return resolve(process.env.BARBEARIA_APP_DIR ?? process.cwd());
}

function dataDir(): string {
  return resolve(process.env.BARBEARIA_DATA_DIR ?? join(appDir(), "data"));
}

async function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}: tempo esgotado (${ms} ms)`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type JournalEntry = { tag: string; when: number };

async function readJournal(): Promise<JournalEntry[] | null> {
  try {
    const raw = await readFile(join(resolve(process.env.MIGRATIONS_DIR ?? join(appDir(), "drizzle")), "meta", "_journal.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || !("entries" in parsed) || !Array.isArray(parsed.entries)) return null;
    return parsed.entries.filter(
      (entry): entry is JournalEntry =>
        typeof entry === "object" && entry !== null && typeof entry.tag === "string" && typeof entry.when === "number",
    );
  } catch {
    return null;
  }
}

export async function probeDatabase(): Promise<Check> {
  const started = Date.now();
  try {
    await withTimeout(getDb().execute(sql`select 1`), PROBE_TIMEOUT_MS, "banco");
    const latencyMs = Date.now() - started;

    const journal = await readJournal();
    const applied = await withTimeout(
      getDb().execute(sql`select count(*)::int as total, max(created_at) as last from drizzle.__drizzle_migrations`),
      PROBE_TIMEOUT_MS,
      "migrações",
    );
    const row = (applied.rows?.[0] ?? {}) as { total?: number; last?: string | number | null };
    const appliedCount = typeof row.total === "number" ? row.total : Number(row.total ?? 0);
    const lastWhen = row.last === null || row.last === undefined ? null : Number(row.last);
    const lastTag = journal && lastWhen !== null ? (journal.find((entry) => entry.when === lastWhen)?.tag ?? null) : null;

    return databaseCheck({
      ok: true,
      latencyMs,
      appliedMigrations: appliedCount,
      totalMigrations: journal?.length,
      lastMigration: lastTag,
    });
  } catch (error) {
    return databaseCheck({
      ok: false,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function probeLicense(): Promise<Check> {
  try {
    const { evaluation } = await getLicenseStatus();
    return licenseCheck({
      state: evaluation.state,
      canWrite: evaluation.canWrite,
      daysUntilExpiry: evaluation.daysUntilExpiry,
      graceDaysRemaining: evaluation.graceDaysRemaining,
      shopSlug: evaluation.shopSlug,
      validUntil: evaluation.validUntil,
    });
  } catch (error) {
    return {
      level: "fail",
      summary: "Não foi possível ler a licença",
      details: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}

export async function probeDisk(): Promise<Check> {
  // The data folder only exists after installation; in development this falls
  // back to the app folder so the check still answers with a real volume.
  const candidates = [dataDir(), appDir()];
  let lastError: unknown = null;
  for (const dir of candidates) {
    try {
      const stats = await statfs(dir);
      const freeBytes = Number(stats.bavail) * Number(stats.bsize);
      const totalBytes = Number(stats.blocks) * Number(stats.bsize);
      return diskCheck({ freeBytes, totalBytes });
    } catch (error) {
      lastError = error;
    }
  }
  return {
    level: "warn",
    summary: "Não foi possível medir o espaço em disco",
    details: { error: lastError instanceof Error ? lastError.message : String(lastError) },
  };
}

type BackupEntry = { name: string; size: number; at: string };

/** Newest backups first, by the `createdAt` of the manifest written next to each dump. */
export async function listBackups(): Promise<BackupEntry[]> {
  const dir = resolve(process.env.BACKUP_DIR ?? join(dataDir(), "backups"));
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith(".dump"));
  } catch {
    return [];
  }
  const entries = await Promise.all(
    names.map(async (name): Promise<BackupEntry | null> => {
      const path = join(dir, name);
      try {
        const info = await stat(path);
        let at = info.mtime.toISOString();
        try {
          const manifest: unknown = JSON.parse(await readFile(`${path}.json`, "utf8"));
          if (typeof manifest === "object" && manifest !== null && "createdAt" in manifest && typeof manifest.createdAt === "string") {
            const parsed = Date.parse(manifest.createdAt);
            if (Number.isFinite(parsed)) at = new Date(parsed).toISOString();
          }
        } catch {
          // No manifest: fall back to the file date and keep it visible.
        }
        return { name, size: info.size, at };
      } catch {
        return null;
      }
    }),
  );
  return entries.filter((entry): entry is BackupEntry => entry !== null).sort((a, b) => b.at.localeCompare(a.at));
}

export async function probeBackups(now: Date): Promise<Check> {
  const backups = await listBackups();
  const last = backups[0];
  return backupsCheck({
    count: backups.length,
    lastAt: last?.at ?? null,
    lastSizeBytes: last?.size ?? null,
    now,
  });
}

function appVersion(): string {
  // Bundled at build time; the installer may override it with APP_VERSION.
  return process.env.APP_VERSION ?? packageJson.version ?? "desconhecida";
}

export async function collectHealth(now = new Date()): Promise<HealthReport> {
  const [database, license, disk, backups] = await Promise.all([
    probeDatabase(),
    probeLicense(),
    probeDisk(),
    probeBackups(now),
  ]);
  return buildReport({
    version: appVersion(),
    uptimeSeconds: process.uptime(),
    now,
    checks: { database, license, disk, backups },
  });
}
