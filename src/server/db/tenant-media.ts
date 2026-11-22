import "server-only";

import type { Executor } from "./client";
import type { ShopId } from "./shop-id";

/**
 * Tenant-scoped media data (T10). Owner: storage agent. Every statement is
 * bound to `shopId` from the closure; an id of another shop behaves as missing.
 * Mounted as `tenantDb(shopId).media`.
 */
export function mediaStore(shopId: ShopId, db: Executor) {
  void db;
  return { shopId };
}
