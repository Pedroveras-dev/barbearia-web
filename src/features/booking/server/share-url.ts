import "server-only";

import { headers } from "next/headers";

import { getPlatformEnv } from "@/lib/env";
import { getSiteEnv } from "@/lib/site-env";
import { trustedAuthority } from "@/server/seo/authority";
import type { HostShop } from "@/server/tenant/resolve";

/**
 * Absolute address of a path on the shop's own host, for links people send
 * (WhatsApp, Instagram bio). The authority is the Host header validated like
 * the canonical URL (D-T39: never X-Forwarded-*, port kept); http only with
 * APP_ENV=local. Null when the request is not on this shop's host.
 */
export async function shopUrl(shop: HostShop, path: `/${string}`): Promise<string | null> {
  const authority = trustedAuthority((await headers()).get("host"), getPlatformEnv().PLATFORM_ROOT_DOMAIN, { shop: shop.host });
  if (!authority) return null;
  const scheme = getSiteEnv().appEnv === "local" ? "http" : "https";
  return `${scheme}://${authority}${path}`;
}
