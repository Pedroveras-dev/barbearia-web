import "server-only";

import { cache } from "react";

import type { HostShop } from "@/features/shops";
import { resolveContent, type ShopContent } from "@/server/branding/content";
import { resolveTheme, type ResolvedTheme } from "@/server/branding/theme";
import { tenantDb } from "@/server/db/tenant";

export type ShopBranding = {
  theme: ResolvedTheme;
  content: ShopContent;
  /** "default": no identity configured; "fallback": stored values were invalid and were replaced. */
  source: "configured" | "default" | "fallback";
  issues: string[];
};

/**
 * Identity of the shop selected by the host, read through tenantDb(shop.id)
 * and always resolved to safe values. Deduplicated per request (layout and
 * page both need it).
 */
export const getShopBranding = cache(async (shop: HostShop): Promise<ShopBranding> => {
  const stored = await tenantDb(shop.id).branding.get();
  if (!stored) return { theme: resolveTheme(undefined, shop.name).theme, content: {}, source: "default", issues: [] };
  const { theme, issues } = resolveTheme(stored.theme, shop.name);
  return { theme, content: resolveContent(stored.content), source: issues.length > 0 ? "fallback" : "configured", issues };
});
