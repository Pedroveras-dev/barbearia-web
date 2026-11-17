import { isValidHostname } from "@/lib/hostname";
import { RESERVED_SHOP_SLUGS, shopSlugSchema } from "@/server/platform/shop-input";

/**
 * Pure host parsing/classification (no I/O). Only the raw `Host` header is
 * accepted as input: X-Forwarded-Host and client tenant headers are never
 * trusted until a proxy chain is defined (decision D-J08).
 */

/**
 * Lowercases and strips a valid port. Returns null for anything ambiguous:
 * empty, userinfo, IPv6 literals, trailing dot, invalid port, non-ASCII.
 */
export function normalizeHost(rawHost: string | null | undefined): string | null {
  if (!rawHost) return null;
  const value = rawHost.trim().toLowerCase();
  const match = /^([^:]+)(?::(\d{1,5}))?$/.exec(value);
  if (!match) return null;
  const [, hostname = "", port] = match;
  if (port !== undefined) {
    const portNumber = Number(port);
    if (portNumber < 1 || portNumber > 65535) return null;
  }
  return isValidHostname(hostname) ? hostname : null;
}

export type HostTarget =
  | { kind: "platform" }
  | { kind: "tenant"; host: string; slug: string }
  | { kind: "unknown" };

/**
 * - `<root>` and `www.<root>` → platform.
 * - `<slug>.<root>` with exactly one non-reserved label → tenant.
 * - Anything else (other suffixes, deeper subdomains, reserved slugs) → unknown.
 *   Custom domains (Phase 5) are intentionally unknown for now.
 */
export function classifyHost(host: string | null, rootDomain: string): HostTarget {
  if (!host) return { kind: "unknown" };
  if (host === rootDomain || host === `www.${rootDomain}`) return { kind: "platform" };

  const suffix = `.${rootDomain}`;
  if (!host.endsWith(suffix)) return { kind: "unknown" };

  const label = host.slice(0, -suffix.length);
  if (label.includes(".")) return { kind: "unknown" };
  if (RESERVED_SHOP_SLUGS.has(label)) return { kind: "unknown" };
  if (!shopSlugSchema.safeParse(label).success) return { kind: "unknown" };

  return { kind: "tenant", host, slug: label };
}
