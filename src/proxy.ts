import { NextResponse, type NextRequest } from "next/server";

import { getPlatformEnv } from "@/lib/env";
import { getAuthConfig } from "@/server/auth/config";
import { sessionCookieName } from "@/server/auth/cookie";
import { checkSession } from "@/server/auth/sessions";
import type { ShopId } from "@/server/db/shop-id";
import { getShopByHost } from "@/server/tenant/resolve";
import { decideRoute } from "@/server/tenant/routing";

/**
 * Host → platform or tenant route. Routing only: authorization of private data
 * and mutations happens next to the data (D-J09). Only the `Host` header is
 * read; X-Forwarded-Host and client tenant headers are ignored (D-J08).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { PLATFORM_ROOT_DOMAIN } = getPlatformEnv();
  const decision = decideRoute({
    rawHost: request.headers.get("host"),
    pathname: request.nextUrl.pathname,
    rootDomain: PLATFORM_ROOT_DOMAIN,
  });

  if (decision.action === "reject") return reject(decision.status);
  if (decision.action === "platform") return withVaryHost(NextResponse.next());

  // Existence check here so unknown shops get a real 404 before streaming (D-T09).
  const shop = await getShopByHost(decision.host, PLATFORM_ROOT_DOMAIN);
  if (!shop) return reject(404);

  if (isProtectedPath(request.nextUrl.pathname)) {
    const gate = await gateProtected(request, shop.id);
    if (gate) return gate;
  }

  return withVaryHost(NextResponse.rewrite(internalUrl(request, decision.rewritePath)));
}

function isProtectedPath(pathname: string): boolean {
  return pathname === "/painel" || pathname.startsWith("/painel/");
}

/**
 * Protected area: answers with real status codes (303 to the login page, 403
 * for a session of another shop) before rendering. This is not the
 * authorization itself: pages and actions re-check the session next to the
 * data. Here user activity is recorded (`touch`), except for automatic
 * prefetches, so background requests never keep a session alive.
 */
async function gateProtected(request: NextRequest, shopId: ShopId): Promise<NextResponse | null> {
  const token = request.cookies.get(sessionCookieName(getAuthConfig()))?.value;
  const check = await checkSession(token, shopId, new Date(), { touch: !isPrefetch(request) });
  if (check.status === "foreign") return reject(403);
  if (check.status === "valid") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null; // Server Actions refuse on their own.
  const path = check.status === "ended" ? "/entrar?motivo=sessao-expirada" : "/entrar";
  // Built on request.url (same origin Next compares with), which Next turns into a
  // relative Location, so the browser stays on the public host it used (verified by HTTP test).
  const location = new URL(path, request.url).toString();
  return withVaryHost(new NextResponse(null, { status: 303, headers: { location, "cache-control": "no-store" } }));
}

function isPrefetch(request: NextRequest): boolean {
  const purpose = `${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("purpose") ?? ""}`;
  return request.headers.has("next-router-prefetch") || purpose.includes("prefetch");
}

/**
 * Builds the rewrite target on `request.url`, whose origin is the one Next.js
 * compares against. `request.nextUrl` may differ (it normalizes 127.0.0.1 to
 * localhost and follows X-Forwarded-Proto), and a different origin turns the
 * rewrite into an external proxy request — verified on Next 16.4.6
 * (server/lib/router-utils/resolve-routes.js). Never use client data as origin.
 * Observed locally on Next 16.4.6 (D-T14, not a general Next.js rule): with
 * `next start -H 127.0.0.1` the tenant rewrite answers 404; `-H localhost`
 * works. Re-validate behind the real reverse proxy (P-T02).
 */
function internalUrl(request: NextRequest, pathname: string): URL {
  const base = new URL(request.url);
  const target = new URL(pathname, base);
  target.search = request.nextUrl.search;
  if (target.origin !== base.origin) throw new Error("Internal rewrite must keep the request origin");
  return target;
}

const REJECT_BODY = { 400: "Requisição inválida", 403: "Acesso negado", 404: "Página não encontrada" } as const;

function reject(status: keyof typeof REJECT_BODY): NextResponse {
  const body = REJECT_BODY[status];
  return withVaryHost(
    new NextResponse(body, {
      status,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    }),
  );
}

function withVaryHost(response: NextResponse): NextResponse {
  response.headers.set("vary", "Host");
  return response;
}

export const config = {
  // Static build assets are host-independent; everything else is routed by host.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
