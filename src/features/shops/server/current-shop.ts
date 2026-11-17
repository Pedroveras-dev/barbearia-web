import "server-only";

import { headers } from "next/headers";

import { getPlatformEnv } from "@/lib/env";
import { normalizeHost } from "@/server/tenant/host";
import { getShopByHost, type HostShop } from "@/server/tenant/resolve";

/**
 * Shop selected by the current request's Host header. The `[domain]` route
 * segment is only accepted when it equals that host, so the internal rewrite
 * target cannot be used to read another shop (defense in depth behind the proxy).
 * Selecting a shop does not authorize private data or mutations.
 */
export async function getCurrentShop(domainSegment: string): Promise<HostShop | null> {
  const rawHost = (await headers()).get("host");
  const host = normalizeHost(rawHost);
  if (!host || host !== safeDecode(domainSegment)) return null;
  return getShopByHost(host, getPlatformEnv().PLATFORM_ROOT_DOMAIN);
}

function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return null;
  }
}
