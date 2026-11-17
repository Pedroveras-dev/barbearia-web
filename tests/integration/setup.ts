import { sql } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";

import { closeDb, getDb } from "@/server/db/client";

import { resolveTestDatabaseUrl } from "./test-database";

// The app reads DATABASE_URL; point it at the guarded test database.
process.env.DATABASE_URL = resolveTestDatabaseUrl();

beforeEach(async () => {
  await getDb().execute(sql`TRUNCATE TABLE haircuts, shops RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await closeDb();
});
