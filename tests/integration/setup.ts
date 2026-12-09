import { sql } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";

import { closeDb, getDb } from "@/server/db/client";
import { resetPublicReadState } from "@/server/protection/public-reads";

import { resolveTestDatabaseUrl } from "./test-database";

// The app reads DATABASE_URL; point it at the guarded test database.
process.env.DATABASE_URL = resolveTestDatabaseUrl();

beforeEach(async () => {
  // Shops are recreated with new ids for every test: forget cached lookups and queue data.
  resetPublicReadState();
  await getDb().execute(sql`TRUNCATE TABLE haircuts, shops RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await closeDb();
});
