/**
 * Paths the platform host answers (P-T07, T11). Anything else gets a real 404
 * from the proxy instead of an empty 200 page. Pure.
 *
 * - "/" is the platform page (its RSC/prefetch and Server Action requests use
 *   the same pathname with query or headers);
 * - "/robots.txt" is answered by the proxy itself;
 * - "/_next/…" covers framework requests the matcher does not already skip;
 *   "/__nextjs…" are development-only endpoints of `next dev`;
 * - "/favicon.ico" (also skipped by the matcher; listed for clarity);
 * - "/api/pagamentos/retorno": Mercado Pago OAuth callback (static redirect URI, Fase 3).
 * There is no `public/` folder; a new platform route must be added here.
 */
const EXACT = new Set(["/", "/robots.txt", "/favicon.ico", "/api/pagamentos/retorno"]);

export function isPlatformPath(pathname: string): boolean {
  return EXACT.has(pathname) || pathname.startsWith("/_next/") || pathname.startsWith("/__nextjs");
}
