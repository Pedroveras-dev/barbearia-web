import "server-only";

import { cache } from "react";

import type { HostShop } from "@/features/shops";
import { resolveContent, type ShopContent } from "@/server/branding/content";
import { resolveTheme, type ResolvedTheme } from "@/server/branding/theme";
import { logger } from "@/lib/logger";
import { tenantDb } from "@/server/db/tenant";
import { publicRead } from "@/server/protection/public-reads";

export type ShopBranding = {
  theme: ResolvedTheme;
  content: ShopContent;
  /** "default": no identity configured; "fallback": stored values were invalid and were replaced; "unavailable": not read now (busy or database error), neutral theme meanwhile. */
  source: "configured" | "default" | "fallback" | "unavailable";
  issues: string[];
};

/**
 * Identity of the shop selected by the host, read through tenantDb(shop.id)
 * and always resolved to safe values. Deduplicated per request (layout and
 * page both need it).
 */
export const getShopBranding = cache(async (shop: HostShop): Promise<ShopBranding> => {
  let stored;
  try {
    // Every page reads it (layout): the shop's own slots on the public pool (audit plan C1.3).
    stored = await publicRead(shop.id, (db) => tenantDb(shop.id, db).branding.get());
  } catch (error) {
    // A flooded shop or a database error shows the neutral theme instead of an error page.
    logger.error({ area: "identidade", erro: error instanceof Error ? error.name : "desconhecido" }, "leitura da identidade indisponível");
    return { theme: resolveTheme(undefined, shop.name).theme, content: {}, source: "unavailable", issues: [] };
  }
  if (!stored) return { theme: resolveTheme(undefined, shop.name).theme, content: {}, source: "default", issues: [] };
  const { theme, issues } = resolveTheme(stored.theme, shop.name);
  return { theme, content: resolveContent(stored.content), source: issues.length > 0 ? "fallback" : "configured", issues };
});
