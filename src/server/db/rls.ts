import "server-only";

import { sql } from "drizzle-orm";

import type { Executor } from "./client";
import type { ShopId } from "./shop-id";

/**
 * Runs `work` in a transaction (a savepoint when `db` already is one) where
 * row level security sees only `shopId` (migration 0011: policies on
 * `app.shop_id`). Every statement on the Fase 2 tables goes through here, so
 * a missing filter in the code still cannot cross shops for any role without
 * BYPASSRLS. `set_config(..., true)` lasts until the end of the transaction.
 */
export function withShopRls<T>(db: Executor, shopId: ShopId, work: (tx: Executor) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.shop_id', ${shopId}, true)`);
    return work(tx);
  });
}
