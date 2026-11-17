import "server-only";

import type { ShopId } from "@/server/db/shop-id";
import { findShopBySlug } from "@/server/platform/shops";

import { classifyHost, normalizeHost } from "./host";

/** Public identity of the shop selected by the host. Selecting ≠ authorizing (D-J09). */
export type HostShop = { id: ShopId; slug: string; name: string; host: string };

/**
 * Centralized exception to tenant scoping: resolving which shop a host belongs to.
 * Read-only by design (guide 2.4 item 3: reading never writes).
 */
export async function getShopByHost(rawHost: string | null, rootDomain: string): Promise<HostShop | null> {
  const target = classifyHost(normalizeHost(rawHost), rootDomain);
  if (target.kind !== "tenant") return null;
  const shop = await findShopBySlug(target.slug);
  return shop ? { id: shop.id, slug: shop.slug, name: shop.name, host: target.host } : null;
}
