import "server-only";

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getServerEnv } from "@/lib/env";

import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

let pool: Pool | undefined;
let database: Database | undefined;

/**
 * Raw database access. Feature code must not import this module:
 * use `tenantDb(shopId)` for tenant data and `server/platform` for platform data.
 */
export function getDb(): Database {
  if (!database) {
    pool = new Pool({ connectionString: getServerEnv().DATABASE_URL, max: 10 });
    database = drizzle(pool, { schema });
  }
  return database;
}

export async function closeDb(): Promise<void> {
  const current = pool;
  pool = undefined;
  database = undefined;
  await current?.end();
}
