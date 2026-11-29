import type { Metadata } from "next";

/**
 * T11 SEO contract (owner: integration). Implemented by the metadata agent in
 * src/server/seo/*; called by the route files (owned by the content agent)
 * inside `generateMetadata`. Pure builders: the caller passes the validated
 * host (never X-Forwarded-Host or anything from the browser), the shop data
 * already read through tenantDb, and the site environment.
 *
 * Rules (docs/claude/PLATAFORMA.md):
 * - title, description and canonical URL coherent with the trusted host;
 * - robots "noindex, nofollow" unless SiteEnv.indexable (production + allow);
 * - private pages (painel, entrar, definir-senha) are ALWAYS noindex;
 * - nothing of another shop, and no invented commercial data.
 */
export type PageKind =
  | { kind: "platform-home" }
  | { kind: "shop-home"; shopName: string; tagline: string | null; neighborhood: string | null; demo: boolean }
  | { kind: "shop-catalog"; shopName: string; categoryLabel: string | null; demo: boolean }
  | { kind: "shop-haircut"; shopName: string; haircutName: string; description: string | null; demo: boolean }
  | { kind: "private"; title: string };

export type MetadataInput = {
  page: PageKind;
  /** Normalized host the proxy accepted (e.g. "barbearia-a.localhost:3100" or "a.barbearia.test"). */
  host: string;
  /** Canonical path (no query except a validated catalog filter), e.g. "/cortes?categoria=degrade". */
  path: string;
};

export type BuildMetadata = (input: MetadataInput) => Metadata;
