import { NextResponse, type NextRequest } from "next/server";

import { getPlatformEnv } from "@/lib/env";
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

  return withVaryHost(NextResponse.rewrite(internalUrl(request, decision.rewritePath)));
}

/**
 * Builds the rewrite target on `request.url`, whose origin is the one Next.js
 * compares against. `request.nextUrl` may differ (it normalizes 127.0.0.1 to
 * localhost and follows X-Forwarded-Proto), and a different origin turns the
 * rewrite into an external proxy request — verified on Next 16.4.6
 * (server/lib/router-utils/resolve-routes.js). Never use client data as origin.
 * Operational constraint (D-T14): do not start the server bound to 127.x or ::1
 * (`next start -H 127.0.0.1`): Next.js then compares against a different origin
 * and every rewrite becomes an external proxy request.
 */
function internalUrl(request: NextRequest, pathname: string): URL {
  const base = new URL(request.url);
  const target = new URL(pathname, base);
  target.search = request.nextUrl.search;
  if (target.origin !== base.origin) throw new Error("Internal rewrite must keep the request origin");
  return target;
}

function reject(status: 400 | 404): NextResponse {
  const body = status === 400 ? "Requisição inválida" : "Página não encontrada";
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
