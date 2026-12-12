import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import pg from "pg";

/**
 * Applies the SQL files in `drizzle/` exactly like drizzle-kit's migrator, so a
 * database prepared by `npm run db:migrate` and one prepared by the installer
 * share the same history table (`drizzle.__drizzle_migrations`).
 *
 * Runs with the standalone build: only Node's builtins and `pg`.
 */
const LOCK_KEY = 814_322; // arbitrary, stable for this product

function readJournal(dir) {
  const path = `${dir}/meta/_journal.json`;
  if (!existsSync(path)) throw new Error(`Journal de migrações não encontrado: ${path}`);
  const journal = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(journal.entries)) throw new Error("Journal de migrações inválido");
  return journal.entries;
}

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

export async function migrate({ databaseUrl, migrationsDir, log = console.log }) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
    await client.query(`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id serial PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint NOT NULL
    )`);

    const entries = [...readJournal(migrationsDir)].sort((a, b) => a.when - b.when);
    const applied = await client.query("SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at");
    const byWhen = new Map(applied.rows.map((row) => [Number(row.created_at), String(row.hash)]));
    const lastApplied = applied.rows.length === 0 ? 0 : Number(applied.rows[applied.rows.length - 1].created_at);

    let count = 0;
    for (const entry of entries) {
      const sqlPath = `${migrationsDir}/${entry.tag}.sql`;
      if (!existsSync(sqlPath)) throw new Error(`Migração sem arquivo SQL: ${sqlPath}`);
      const sql = readFileSync(sqlPath, "utf8");
      const hash = sha256(sql);

      if (entry.when <= lastApplied) {
        const known = byWhen.get(Number(entry.when));
        if (known && known !== hash) throw new Error(`Migração ${entry.tag} mudou depois de aplicada`);
        continue;
      }

      log(`Aplicando ${entry.tag}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)", [hash, entry.when]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Falha na migração ${entry.tag}: ${error.message}`, { cause: error });
      }
      count += 1;
    }
    return { applied: count, total: entries.length };
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

export function migrationsSummary({ migrationsDir }) {
  const entries = readJournal(migrationsDir);
  return { total: entries.length, last: entries.at(-1)?.tag ?? null };
}
