import "server-only";

import { cache } from "react";

import type { HostShop } from "@/features/shops";
import { resolveContent, type ShopContent } from "@/server/branding/content";
import { resolveTheme, type ResolvedTheme } from "@/server/branding/theme";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { logPublicReadFailure, publicRead } from "@/server/protection/public-reads";

export type ShopBranding = {
  theme: ResolvedTheme;
  content: ShopContent;
  /** "default": no identity configured; "fallback": stored values were invalid and were replaced; "unavailable": not read now (busy or database error), neutral theme meanwhile. */
  source: "configured" | "default" | "fallback" | "unavailable";
  issues: string[];
};

type Stored = Awaited<ReturnType<ReturnType<typeof tenantDb>["branding"]["get"]>>;

/** One read per request and shop, shared by the layout, the page and the header. */
const readStored = cache(async (shopId: ShopId): Promise<{ ok: true; stored: Stored } | { ok: false }> => {
  try {
    // Every page reads it (layout): the shop's own slots on the public pool (audit plan C1.3).
    return { ok: true, stored: await publicRead(shopId, (db) => tenantDb(shopId, db).branding.get()) };
  } catch (error) {
    logPublicReadFailure("identidade", shopId, error);
    return { ok: false };
  }
});

/**
 * Identity of the shop selected by the host, read through tenantDb(shop.id)
 * and always resolved to safe values. Deduplicated per request (layout and
 * page both need it).
 */
export const getShopBranding = cache(async (shop: HostShop): Promise<ShopBranding> => {
  const read = await readStored(shop.id);
  // A flooded shop or a database error shows the neutral theme instead of an error page.
  if (!read.ok) return { theme: resolveTheme(undefined, shop.name).theme, content: {}, source: "unavailable", issues: [] };
  if (!read.stored) return { theme: resolveTheme(undefined, shop.name).theme, content: {}, source: "default", issues: [] };
  const { theme, issues } = resolveTheme(read.stored.theme, shop.name);
  return { theme, content: resolveContent(read.stored.content), source: issues.length > 0 ? "fallback" : "configured", issues };
});

/** Public text of a shop by id (the header needs only this); empty when it cannot be read now. */
export async function getShopContent(shopId: ShopId): Promise<ShopContent> {
  const read = await readStored(shopId);
  return read.ok && read.stored ? resolveContent(read.stored.content) : {};
}
