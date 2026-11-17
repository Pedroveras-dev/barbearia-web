import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { resolveTestDatabaseUrl } from "./test-database";

/** Applies the committed SQL migrations to the test database once per run. */
export default async function globalSetup(): Promise<void> {
  const pool = new Pool({ connectionString: resolveTestDatabaseUrl(), max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }
}
