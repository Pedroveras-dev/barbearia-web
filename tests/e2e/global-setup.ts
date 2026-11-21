import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { hash, type Algorithm } from "@node-rs/argon2";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { TestProject } from "vitest/node";

import { resolveTestDatabaseUrl } from "../integration/test-database";

export const E2E_PORT = 3199;
export const E2E_ROOT_DOMAIN = "barbearia.test";

/**
 * Runs the production build (`next start`) against the guarded test database
 * with shops A and B, so the real proxy and routing are exercised over HTTP.
 * Requires `npm run build` first.
 */
export default async function globalSetup(project: TestProject): Promise<() => Promise<void>> {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Run `npm run build` before the e2e tests");
  const databaseUrl = resolveTestDatabaseUrl();

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
    await pool.query("TRUNCATE TABLE haircuts, shops RESTART IDENTITY CASCADE");
    await pool.query(
      "INSERT INTO shops (slug, name) VALUES ('a', 'Barbearia A (fictícia)'), ('b', 'Barbearia B (fictícia)')",
    );
    // Test credentials are random per run: nothing reusable is committed.
    const passwords = { ownerA: newPassword(), barberA: newPassword(), ownerB: newPassword() };
    for (const [slug, username, role, password] of [
      ["a", "dono", "owner", passwords.ownerA],
      ["a", "barbeiro", "barber", passwords.barberA],
      ["b", "dono", "owner", passwords.ownerB],
    ] as const) {
      const passwordHash = await hash(password, { algorithm: 2 as Algorithm, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
      await pool.query(
        "INSERT INTO users (shop_id, username, role, password_hash) SELECT id, $2, $3, $4 FROM shops WHERE slug = $1",
        [slug, username, role, passwordHash],
      );
    }
    project.provide("passwords", passwords);

    // Queue thermometer: A and B always open with the 60 min proposal; A has a fresh
    // normal report, B a report 121 min old (stale). The broken shop has no settings.
    const alwaysOpen = JSON.parse(readFileSync("scripts/queue/sempre-aberta.json", "utf8"));
    await pool.query("INSERT INTO queue_settings (shop_id, config) SELECT id, $1 FROM shops WHERE slug IN ('a', 'b')", [alwaysOpen]);
    await pool.query("INSERT INTO queue_status (shop_id, wait_minutes, paused, updated_at) SELECT id, 25, false, now() FROM shops WHERE slug = 'a'");
    await pool.query(
      "INSERT INTO queue_status (shop_id, wait_minutes, paused, updated_at) SELECT id, 90, false, now() - interval '121 minutes' FROM shops WHERE slug = 'b'",
    );

    // Demo identities for A and B, plus a shop whose stored theme is broken (fallback test).
    for (const [slug, file] of [["a", "barbearia-a"], ["b", "barbearia-b"]] as const) {
      const data = JSON.parse(readFileSync(`scripts/themes/${file}.json`, "utf8"));
      await pool.query(
        "INSERT INTO shop_branding (shop_id, theme, content) SELECT id, $2, $3 FROM shops WHERE slug = $1",
        [slug, data.theme, data.content],
      );
    }
    await pool.query("INSERT INTO shops (slug, name) VALUES ('quebrada', 'Barbearia Quebrada (fictícia)')");
    await pool.query(
      "INSERT INTO shop_branding (shop_id, theme, content) SELECT id, $1, $2 FROM shops WHERE slug = 'quebrada'",
      [
        { version: 1, mode: "light", colors: { primary: "red;}body{display:none" }, radius: "huge" },
        { tagline: "<script>alert(1)</script>" },
      ],
    );
  } finally {
    await pool.end();
  }

  const server = spawn("node_modules/.bin/next", ["start", "-p", String(E2E_PORT), "-H", "localhost"], {
    env: { ...process.env, NODE_ENV: "production", DATABASE_URL: databaseUrl, PLATFORM_ROOT_DOMAIN: E2E_ROOT_DOMAIN },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForReady(server);

  return async () => {
    server.kill("SIGTERM");
  };
}

function newPassword(): string {
  return `${randomBytes(12).toString("base64url")} ${randomBytes(6).toString("hex")}`;
}

declare module "vitest" {
  export interface ProvidedContext {
    passwords: { ownerA: string; barberA: string; ownerB: string };
  }
}

function waitForReady(server: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("next start did not become ready")), 30_000);
    let output = "";
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (/Ready in|ready started/i.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    };
    server.stdout?.on("data", onData);
    server.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    server.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`next start exited with ${code}: ${output}`));
    });
  });
}
