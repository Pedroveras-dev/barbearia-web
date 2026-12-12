import "server-only";

import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";

import { getServerEnv } from "@/lib/env";
import { processSingleton } from "@/lib/process-singleton";
import { getProtectionConfig } from "@/server/protection/config";

import * as coreSchema from "./schema";
import * as agendaSchema from "./schema-agenda";
import * as mediaSchema from "./schema-media";
import * as paymentSchema from "./schema-payments";

const schema = { ...coreSchema, ...mediaSchema, ...agendaSchema, ...paymentSchema };

export type Database = NodePgDatabase<typeof schema>;
/** The database or an open transaction. */
export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

type Pools = { pool?: Pool; database?: Database; publicPool?: Pool; publicDatabase?: Database };
/** Shared by every bundle of the process: one main pool and one public pool, never one per route. */
const pools = processSingleton<Pools>("db-pools", () => ({}));

/**
 * Raw database access. Feature code must not import this module:
 * use `tenantDb(shopId)` for tenant data and `server/platform` for platform data.
 */
export function getDb(): Database {
  if (!pools.database) {
    pools.pool = new Pool({ connectionString: getServerEnv().DATABASE_URL, max: getProtectionConfig().DB_POOL_MAX });
    pools.database = drizzle(pools.pool, { schema });
  }
  return pools.database;
}

/**
 * Separate, smaller pool for public reads by visitors (audit plan C1.3): a
 * flood of public pages can exhaust only this one, never the connections the
 * panel, login and writes use. Waiting for a connection fails after 3 s, so
 * a flood answers "unavailable" quickly instead of piling requests up.
 * Used only through server/protection/public-reads.ts.
 */
export function getPublicDb(): Database {
  if (!pools.publicDatabase) {
    pools.publicPool = new Pool({
      connectionString: getServerEnv().DATABASE_URL,
      max: getProtectionConfig().PUBLIC_DB_POOL_MAX,
      connectionTimeoutMillis: 3_000,
    });
    pools.publicDatabase = drizzle(pools.publicPool, { schema });
  }
  return pools.publicDatabase;
}

export async function closeDb(): Promise<void> {
  const current = [pools.pool, pools.publicPool];
  pools.pool = undefined;
  pools.database = undefined;
  pools.publicPool = undefined;
  pools.publicDatabase = undefined;
  await Promise.all(current.map((item) => item?.end()));
}
