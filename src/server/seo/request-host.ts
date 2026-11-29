import "server-only";

import { headers } from "next/headers";

import { getPlatformEnv } from "@/lib/env";

import { trustedAuthority } from "./authority";

/**
 * Trusted host for metadata, read ONLY from the request's `Host` header
 * (never X-Forwarded-Host, D-J08) and kept with its port. Reading headers()
 * makes the caller request-time (Cache Components).
 */

/** Platform page: the root domain (www folds into it), or null on any other host. */
export async function platformHost(): Promise<string | null> {
  return trustedAuthority((await headers()).get("host"), getPlatformEnv().PLATFORM_ROOT_DOMAIN, "platform");
}

/**
 * Shop pages: the Host header when it matches the `[domain]` route segment
 * (same rule as getCurrentShop), with the port the browser used; else null.
 */
export async function shopHost(domainSegment: string): Promise<string | null> {
  return trustedAuthority((await headers()).get("host"), getPlatformEnv().PLATFORM_ROOT_DOMAIN, { shop: domainSegment });
}
