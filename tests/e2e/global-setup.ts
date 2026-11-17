import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { resolveTestDatabaseUrl } from "../integration/test-database";

export const E2E_PORT = 3199;
export const E2E_ROOT_DOMAIN = "barbearia.test";

/**
 * Runs the production build (`next start`) against the guarded test database
 * with shops A and B, so the real proxy and routing are exercised over HTTP.
 * Requires `npm run build` first.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Run `npm run build` before the e2e tests");
  const databaseUrl = resolveTestDatabaseUrl();

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
    await pool.query("TRUNCATE TABLE haircuts, shops RESTART IDENTITY CASCADE");
    await pool.query(
      "INSERT INTO shops (slug, name) VALUES ('a', 'Barbearia A (fictícia)'), ('b', 'Barbearia B (fictícia)')",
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
