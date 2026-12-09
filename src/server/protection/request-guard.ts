import { NextResponse, type NextRequest } from "next/server";

import { getSiteEnv } from "@/lib/site-env";
import { isPrivatePath } from "@/server/seo/robots";

import { getProtectionConfig } from "./config";
import { clientIpFrom, createRateLimiter, type RateLimiter } from "./rate-limit";
import { httpsOrigin, securityHeaders } from "./security-headers";

/**
 * What the proxy adds to every request (audit plan C1.2 and C1.5). Kept out
 * of proxy.ts so routing stays readable.
 */
let limiter: RateLimiter | undefined;

/**
 * 429 when the client exceeded RATE_LIMIT_PER_MINUTE on this host, or null.
 * Active only when TRUSTED_CLIENT_IP_HEADER names the header the reverse
 * proxy overwrites with the real client IP; otherwise every visitor would
 * look like the same client (or forge any IP), so nothing is limited here.
 */
export function rateLimited(request: NextRequest, hostKey: string): NextResponse | null {
  const config = getProtectionConfig();
  if (!config.TRUSTED_CLIENT_IP_HEADER) return null;
  const ip = clientIpFrom(request.headers.get(config.TRUSTED_CLIENT_IP_HEADER));
  if (!ip) return null;
  limiter ??= createRateLimiter({ perMinute: config.RATE_LIMIT_PER_MINUTE, maxKeys: 50_000 });
  const decision = limiter.hit(`${ip}|${hostKey}`);
  if (decision.allowed) return null;

  const headers = { "retry-after": String(decision.retryAfterSeconds), "cache-control": "no-store" };
  if (request.nextUrl.pathname.startsWith("/api/")) {
    // Error format of Route Handlers (guide 2.3).
    return NextResponse.json(
      { error: { code: "rate_limited", message: "Muitas requisições seguidas. Tente de novo em instantes." } },
      { status: 429, headers },
    );
  }
  return new NextResponse("Muitas requisições seguidas. Tente de novo em instantes.", {
    status: 429,
    headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
  });
}

export function withSecurityHeaders(response: NextResponse, pathname: string): NextResponse {
  const site = getSiteEnv();
  const headers = securityHeaders({
    cspMode: getProtectionConfig().CSP_MODE,
    https: site.appEnv !== "local",
    development: process.env.NODE_ENV === "development",
    mediaOrigin: process.env.MEDIA_STORAGE === "r2" ? httpsOrigin(process.env.R2_PUBLIC_BASE_URL) : null,
    privatePath: isPrivatePath(pathname),
  });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

/** Tests only. */
export function resetRateLimiter(): void {
  limiter = undefined;
}
