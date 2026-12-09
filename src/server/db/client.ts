import "server-only";

import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";

import { getServerEnv } from "@/lib/env";
import { getProtectionConfig } from "@/server/protection/config";

import * as coreSchema from "./schema";
import * as mediaSchema from "./schema-media";

const schema = { ...coreSchema, ...mediaSchema };

export type Database = NodePgDatabase<typeof schema>;
/** The database or an open transaction. */
export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

let pool: Pool | undefined;
let database: Database | undefined;
let publicPool: Pool | undefined;
let publicDatabase: Database | undefined;

/**
 * Raw database access. Feature code must not import this module:
 * use `tenantDb(shopId)` for tenant data and `server/platform` for platform data.
 */
export function getDb(): Database {
  if (!database) {
    pool = new Pool({ connectionString: getServerEnv().DATABASE_URL, max: getProtectionConfig().DB_POOL_MAX });
    database = drizzle(pool, { schema });
  }
  return database;
}

/**
 * Separate, smaller pool for public reads by visitors (audit plan C1.3): a
 * flood of public pages can exhaust only this one, never the connections the
 * panel, login and writes use. Waiting for a connection fails after 3 s, so
 * a flood answers "unavailable" quickly instead of piling requests up.
 * Used only through server/protection/public-reads.ts.
 */
export function getPublicDb(): Database {
  if (!publicDatabase) {
    publicPool = new Pool({
      connectionString: getServerEnv().DATABASE_URL,
      max: getProtectionConfig().PUBLIC_DB_POOL_MAX,
      connectionTimeoutMillis: 3_000,
    });
    publicDatabase = drizzle(publicPool, { schema });
  }
  return publicDatabase;
}

export async function closeDb(): Promise<void> {
  const current = [pool, publicPool];
  pool = undefined;
  database = undefined;
  publicPool = undefined;
  publicDatabase = undefined;
  await Promise.all(current.map((item) => item?.end()));
}
