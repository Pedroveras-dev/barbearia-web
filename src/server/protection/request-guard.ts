import { NextResponse, type NextRequest } from "next/server";

import { processSingleton } from "@/lib/process-singleton";
import { getSiteEnv } from "@/lib/site-env";
import { isPrivatePath } from "@/server/seo/robots";

import { getProtectionConfig } from "./config";
import { clientIpFrom, createRateLimiter, type RateLimiter } from "./rate-limit";
import { httpsOrigin, securityHeaders } from "./security-headers";

/**
 * What the proxy adds to every request (audit plan C1.2 and C1.5). Kept out
 * of proxy.ts so routing stays readable.
 */
const state = processSingleton<{ limiter?: RateLimiter }>("rate-limit", () => ({}));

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
  state.limiter ??= createRateLimiter({ perMinute: config.RATE_LIMIT_PER_MINUTE, maxKeys: 50_000 });
  const decision = state.limiter.hit(`${ip}|${hostKey}`);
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

/** Bodies anyone may send without a session: login, set password, logout, public pages' actions. */
export const PUBLIC_BODY_MAX_BYTES = 64 * 1024;

/**
 * 413/411 for a write whose body exceeds `maxBytes` or does not say its size
 * (security review of 09/12). Next applies one Server Action body limit to
 * every action (9 MB, needed by photo uploads), so without this anyone could
 * send 9 MB to the login. Only a signed-in panel request may send more.
 */
export function oversizedBody(request: NextRequest, maxBytes: number): NextResponse | null {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return null;
  const declared = request.headers.get("content-length");
  if (declared === null) {
    return request.body === null ? null : plain(411, "Informe o tamanho do envio.");
  }
  const size = /^\d{1,12}$/.test(declared) ? Number(declared) : Number.NaN;
  if (!Number.isFinite(size)) return plain(400, "Requisição inválida");
  return size > maxBytes ? plain(413, "Envio grande demais.") : null;
}

function plain(status: number, body: string): NextResponse {
  return new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

/** Tests only. */
export function resetRateLimiter(): void {
  state.limiter = undefined;
}
