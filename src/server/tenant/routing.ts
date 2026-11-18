import { classifyHost, normalizeHost } from "./host";

/**
 * Routing decision taken by `src/proxy.ts` before anything renders.
 * Tenant pages live in `app/(tenant)/[domain]`; the proxy rewrites
 * `a.<root>/x` → `/a.<root>/x`. The internal segment must never be reachable
 * from outside, so any path whose first segment names a host under the root
 * domain is rejected on every host.
 */
export type RouteDecision =
  | { action: "platform" }
  | { action: "tenant"; host: string; slug: string; rewritePath: string }
  | { action: "reject"; status: 400 | 404 };

function firstSegment(pathname: string): string | null {
  const raw = pathname.split("/")[1] ?? "";
  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch {
    return null;
  }
}

function targetsInternalSegment(pathname: string, rootDomain: string): boolean {
  const segment = firstSegment(pathname);
  if (segment === null) return true; // undecodable → refuse
  return segment === rootDomain || segment.endsWith(`.${rootDomain}`);
}

export function decideRoute(input: {
  rawHost: string | null;
  pathname: string;
  rootDomain: string;
}): RouteDecision {
  if (!input.rawHost) return { action: "reject", status: 400 };

  const host = normalizeHost(input.rawHost);
  const target = classifyHost(host, input.rootDomain);
  if (target.kind === "unknown") return { action: "reject", status: 404 };
  if (targetsInternalSegment(input.pathname, input.rootDomain)) return { action: "reject", status: 404 };
  if (target.kind === "platform") return { action: "platform" };

  const rest = input.pathname === "/" ? "" : input.pathname;
  return {
    action: "tenant",
    host: target.host,
    slug: target.slug,
    rewritePath: `/${target.host}${rest}`,
  };
}
