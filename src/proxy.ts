import { NextResponse, type NextRequest } from "next/server";

import { getPlatformEnv } from "@/lib/env";
import { getSiteEnv } from "@/lib/site-env";
import { getAuthConfig } from "@/server/auth/config";
import { sessionCookieName } from "@/server/auth/cookie";
import { checkSession } from "@/server/auth/sessions";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { publicRead } from "@/server/protection/public-reads";
import { oversizedBody, PUBLIC_BODY_MAX_BYTES, rateLimited, withSecurityHeaders } from "@/server/protection/request-guard";
import { robotsTagFor, robotsTxt } from "@/server/seo/robots";
import { isPlatformPath } from "@/server/tenant/platform-paths";
import { getShopByHost } from "@/server/tenant/resolve";
import { decideRoute } from "@/server/tenant/routing";

/**
 * Host → platform or tenant route. Routing only: authorization of private data
 * and mutations happens next to the data (D-J09). Only the `Host` header is
 * read; X-Forwarded-Host and client tenant headers are ignored (D-J08).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  return withSecurityHeaders(withSiteHeaders(await route(request), request.nextUrl.pathname), request.nextUrl.pathname);
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { PLATFORM_ROOT_DOMAIN } = getPlatformEnv();
  const { pathname } = request.nextUrl;
  const decision = decideRoute({ rawHost: request.headers.get("host"), pathname, rootDomain: PLATFORM_ROOT_DOMAIN });

  if (decision.action === "reject") return reject(decision.status);
  // Audit plan C1.2: per client IP and host, before any database work (active only behind a trusted proxy).
  const limited = rateLimited(request, (request.headers.get("host") ?? "").toLowerCase());
  if (limited) return withVaryHost(limited);
  if (decision.action === "platform") {
    if (pathname === "/robots.txt") return robots();
    // P-T07: unknown platform paths get a real 404 instead of an empty 200 page.
    if (!isPlatformPath(pathname)) return reject(404, { home: wantsHtml(request) });
    return withVaryHost(NextResponse.next());
  }

  // Existence check here so unknown shops get a real 404 before streaming (D-T09).
  const shop = await getShopByHost(decision.host, PLATFORM_ROOT_DOMAIN);
  if (!shop) return reject(404);
  if (pathname === "/robots.txt") return robots();

  // P-T05: same reason for a haircut that is malformed, a draft or of another shop.
  const haircutSlug = /^\/cortes\/([^/]+)$/.exec(pathname)?.[1];
  if (haircutSlug !== undefined && !(await isPublishedHaircut(shop.id, haircutSlug))) return reject(404, { home: wantsHtml(request) });

  if (isProtectedPath(pathname)) {
    const gate = await gateProtected(request, shop.id);
    if (gate) return gate;
  } else {
    // Outside the panel nobody needs a large body (security review of 09/12).
    const tooLarge = oversizedBody(request, PUBLIC_BODY_MAX_BYTES);
    if (tooLarge) return withVaryHost(tooLarge);
  }

  return withVaryHost(NextResponse.rewrite(internalUrl(request, decision.rewritePath)));
}

/**
 * One cheap query, scoped by the shop the host selected (tenantDb). Malformed
 * slugs (encoded characters, upper case) are refused by findPublishedBySlug
 * without querying. A database error lets the page answer with its own
 * "unavailable" state rather than claiming the haircut does not exist.
 */
async function isPublishedHaircut(shopId: ShopId, slug: string): Promise<boolean> {
  try {
    return (await publicRead(shopId, (db) => tenantDb(shopId, db).haircuts.findPublishedBySlug(slug))) !== null;
  } catch {
    return true;
  }
}

/** robots.txt for any accepted host (docs/claude/PLATAFORMA.md §4). Same body for every host of an environment. */
function robots(): NextResponse {
  return withVaryHost(
    new NextResponse(robotsTxt(getSiteEnv().indexable), {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
    }),
  );
}

/**
 * Every proxied response says which environment served it (X-App-Env, not a
 * secret) and carries X-Robots-Tag when it must not be indexed: always for
 * private paths, and for everything unless the site is indexable.
 */
function withSiteHeaders(response: NextResponse, pathname: string): NextResponse {
  const env = getSiteEnv();
  response.headers.set("x-app-env", env.appEnv);
  const tag = robotsTagFor(pathname, env.indexable);
  if (tag) response.headers.set("x-robots-tag", tag);
  return response;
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
  if (request.method !== "GET" && request.method !== "HEAD") {
    // Server Actions refuse on their own (with a friendly message); without a session only small bodies get there.
    const tooLarge = oversizedBody(request, PUBLIC_BODY_MAX_BYTES);
    return tooLarge ? withVaryHost(tooLarge) : null;
  }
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

/**
 * `home`: the host exists, so a person in a browser gets a small page with a
 * way back instead of bare text. Constant HTML: nothing from the request or
 * from a shop is written in it.
 */
function reject(status: keyof typeof REJECT_BODY, options: { home?: boolean } = {}): NextResponse {
  const body = options.home ? notFoundHtml() : REJECT_BODY[status];
  return withVaryHost(
    new NextResponse(body, {
      status,
      headers: { "content-type": `text/${options.home ? "html" : "plain"}; charset=utf-8`, "cache-control": "no-store" },
    }),
  );
}

const notFoundHtml = () => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Página não encontrada</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-content:center;padding:1rem;box-sizing:border-box;font:1rem/1.5 system-ui,sans-serif;background:#fff;color:#1c1f23}
main{max-width:32rem}h1{font-size:1.5rem;margin:0 0 .5rem}p{margin:0 0 1.5rem}
a{display:inline-flex;align-items:center;min-height:2.75rem;padding:0 1.25rem;border-radius:.5rem;background:#262a2f;color:#fff;text-decoration:none;font-weight:600}
a:focus-visible{outline:3px solid #262a2f;outline-offset:3px}
</style>
</head>
<body>
<main>
<h1>Página não encontrada</h1>
<p>O endereço acessado não existe ou não está mais disponível.</p>
<a href="/">Ir para o início</a>
</main>
</body>
</html>`;

const wantsHtml = (request: NextRequest) => request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");

function withVaryHost(response: NextResponse): NextResponse {
  response.headers.set("vary", "Host");
  return response;
}

export const config = {
  // Static build assets are host-independent; everything else is routed by host.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
