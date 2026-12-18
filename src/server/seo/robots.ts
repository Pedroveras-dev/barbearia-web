/**
 * Crawling rules (T11). Pure, so the proxy, tests and docs share one source.
 * Private areas are never indexed, whatever the environment says; public pages
 * only when SiteEnv.indexable (production + SITE_INDEXING=allow, D-J05).
 */
export const NOINDEX = "noindex, nofollow";

/** First path segments that are private on a shop host (all methods). */
const PRIVATE_SEGMENTS = new Set(["painel", "entrar", "definir-senha", "sair", "api", "reserva"]);

/** Case-insensitive, segment-exact: "/painel" and "/painel/x" are private, "/painelx" is not. */
export function isPrivatePath(pathname: string): boolean {
  const segment = (pathname.split("/")[1] ?? "").toLowerCase();
  return PRIVATE_SEGMENTS.has(segment);
}

/** Value of X-Robots-Tag for a response, or null when the page may be indexed. */
export function robotsTagFor(pathname: string, indexable: boolean): string | null {
  return !indexable || isPrivatePath(pathname) ? NOINDEX : null;
}

/**
 * robots.txt body. No `Sitemap:` line yet: there is no confirmed production
 * domain (D-J05) and no sitemap route (docs/claude/PLATAFORMA.md §4).
 */
export function robotsTxt(indexable: boolean): string {
  if (!indexable) return "User-agent: *\nDisallow: /\n";
  return ["User-agent: *", "Allow: /", "Disallow: /painel", "Disallow: /entrar", "Disallow: /acesso", "Disallow: /minhas-reservas", "Disallow: /cliente", "Disallow: /definir-senha", "Disallow: /sair", "Disallow: /api/", ""].join("\n");
}
