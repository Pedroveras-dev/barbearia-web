import "server-only";

import { getPlatformEnv } from "@/lib/env";
import type { SiteEnv } from "@/lib/site-env";
import { getShopByHost } from "@/server/tenant/resolve";

import { buildDemoShopUrl } from "../demo-url";

export type DemoShopLink = { slug: string; name: string; homeUrl: string; catalogUrl: string };

/**
 * Fictitious shops listed on the platform page (DEMO_SHOP_SLUGS; always empty
 * in production). Each slug is looked up through the centralized host
 * resolution (server/tenant/resolve), so a slug that does not exist, is
 * reserved or is malformed is simply skipped. Read-only.
 */
export async function loadDemoShops(rawHost: string | null, site: SiteEnv): Promise<DemoShopLink[]> {
  if (site.appEnv === "production" || site.demoShopSlugs.length === 0) return [];
  const rootDomain = getPlatformEnv().PLATFORM_ROOT_DOMAIN;
  const links = await Promise.all(
    site.demoShopSlugs.map(async (slug) => {
      const shop = await getShopByHost(`${slug}.${rootDomain}`, rootDomain);
      if (!shop) return null;
      const homeUrl = buildDemoShopUrl({ rawHost, rootDomain, appEnv: site.appEnv, slug: shop.slug, path: "/" });
      const catalogUrl = buildDemoShopUrl({ rawHost, rootDomain, appEnv: site.appEnv, slug: shop.slug, path: "/cortes" });
      return homeUrl && catalogUrl ? { slug: shop.slug, name: shop.name, homeUrl, catalogUrl } : null;
    }),
  );
  return links.filter((link): link is DemoShopLink => link !== null);
}
