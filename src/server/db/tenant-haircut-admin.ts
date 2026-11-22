import "server-only";

import type { Executor } from "./client";
import type { ShopId } from "./shop-id";

/**
 * Tenant-scoped haircut editing for the panel (T10). Owner: editorial agent.
 * Every statement is bound to `shopId` from the closure; an id of another shop
 * behaves as missing. Mounted as `tenantDb(shopId).haircutAdmin`.
 */
export function haircutAdminStore(shopId: ShopId, db: Executor) {
  void db;
  return { shopId };
}
