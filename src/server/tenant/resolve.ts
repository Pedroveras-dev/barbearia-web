import "server-only";

import type { ShopId } from "@/server/db/shop-id";
import { findShopBySlug } from "@/server/platform/shops";
import { cachedShopLookup } from "@/server/protection/public-reads";

import { classifyHost, normalizeHost } from "./host";

/** Public identity of the shop selected by the host. Selecting ≠ authorizing (D-J09). */
export type HostShop = { id: ShopId; slug: string; name: string; host: string };

/**
 * Cached by slug (SHOP_LOOKUP_CACHE_MS; unknown slugs at most 5 s), so the
 * proxy does not query the database on every request. A shop created in this
 * process is visible at once; one created by the CLI, within 5 s.
 *
 * Centralized exception to tenant scoping: resolving which shop a host belongs to.
 * Read-only by design (guide 2.4 item 3: reading never writes).
 */
export async function getShopByHost(rawHost: string | null, rootDomain: string): Promise<HostShop | null> {
  const target = classifyHost(normalizeHost(rawHost), rootDomain);
  if (target.kind !== "tenant") return null;
  // Done on every request by the proxy and again by the page: reused for a short time (audit plan, DoS).
  const shop = await cachedShopLookup(target.slug, () => findShopBySlug(target.slug));
  return shop ? { id: shop.id, slug: shop.slug, name: shop.name, host: target.host } : null;
}
