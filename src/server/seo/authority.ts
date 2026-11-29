import { isValidHostname } from "@/lib/hostname";
import { classifyHost, normalizeHost } from "@/server/tenant/host";

/**
 * Host used in canonical URLs (T11). Pure: the caller passes the raw `Host`
 * header and nothing else — X-Forwarded-Host and other client headers are
 * never trusted (D-J08). The port the browser used is kept, because the
 * internal `[domain]` segment and `normalizeHost` drop it, and a canonical
 * without it would point locally at a different server. Default ports
 * disappear when the URL is built (`new URL` drops :80/:443).
 */
export type AuthorityExpectation = "platform" | { shop: string };

const AUTHORITY = /^([a-z0-9.-]+)(?::(\d{1,5}))?$/;

/** "hostname" or "hostname:port", lower-cased; null when ambiguous. */
export function parseAuthority(value: string): { hostname: string; port: string | null } | null {
  const match = AUTHORITY.exec(value.trim().toLowerCase());
  if (!match) return null;
  const [, hostname = "", port] = match;
  if (!isValidHostname(hostname)) return null;
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) return null;
  return { hostname, port: port ?? null };
}

/**
 * The Host header's authority when it is the expected platform or shop host,
 * else null. `www.<root>` maps to the root, so the platform has one canonical
 * (D-T12 keeps both hosts serving the same page).
 */
export function trustedAuthority(rawHost: string | null, rootDomain: string, expectation: AuthorityExpectation): string | null {
  if (!rawHost) return null;
  const parsed = parseAuthority(rawHost);
  const host = normalizeHost(rawHost);
  if (!parsed || !host || parsed.hostname !== host) return null;
  const target = classifyHost(host, rootDomain);

  let hostname: string;
  if (expectation === "platform") {
    if (target.kind !== "platform") return null;
    hostname = rootDomain;
  } else {
    if (target.kind !== "tenant" || target.host !== safeLower(expectation.shop)) return null;
    hostname = target.host;
  }
  return parsed.port ? `${hostname}:${parsed.port}` : hostname;
}

function safeLower(segment: string): string | null {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return null;
  }
}
