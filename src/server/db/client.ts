import "server-only";

import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";

import { getServerEnv } from "@/lib/env";

import * as coreSchema from "./schema";
import * as mediaSchema from "./schema-media";

const schema = { ...coreSchema, ...mediaSchema };

export type Database = NodePgDatabase<typeof schema>;
/** The database or an open transaction. */
export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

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
