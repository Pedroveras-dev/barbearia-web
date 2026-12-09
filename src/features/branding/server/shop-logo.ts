import "server-only";

import { cache } from "react";

import type { ShopId } from "@/server/db/shop-id";
import { mediaPublicReads } from "@/server/media";
import { logPublicReadFailure } from "@/server/protection/public-reads";

export type ShopLogo = { url: string; width: number; height: number };

// Same rule as the showcase photos: a site path (local storage) or an https URL (R2) only.
const SAFE_URL = /^(?:\/(?!\/)|https:\/\/)[^\s"'<>\\]{1,2000}$/;
const SIDE = (value: number) => Number.isInteger(value) && value >= 1 && value <= 10000;

/**
 * Public logo of the shop (no consent: it is the shop's own mark). A read
 * failure or an unexpected value falls back to the monogram, never to a
 * broken image. Deduplicated per request (header and panel both need it).
 */
export const getShopLogo = cache(async (shopId: ShopId): Promise<ShopLogo | null> => {
  try {
    const logo = await mediaPublicReads.getLogo(shopId);
    if (!logo || !SAFE_URL.test(logo.url) || !SIDE(logo.width) || !SIDE(logo.height)) return null;
    return { url: logo.url, width: logo.width, height: logo.height };
  } catch (error) {
    logPublicReadFailure("logo", shopId, error);
    return null;
  }
});
