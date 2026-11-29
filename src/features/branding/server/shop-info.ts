import "server-only";

import { resolveContent } from "@/server/branding/content";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { resolveQueueSettings } from "@/server/queue/opening-hours";

import { contactLinks, formatWeeklyHours, type ContactLink, type DayHours } from "../shop-info";

export type ShopInfo = {
  address: string | null;
  contacts: ContactLink[];
  /** Null when the queue settings are missing or invalid: the hours are omitted, never guessed. */
  hours: DayHours[] | null;
  demo: boolean;
};

/**
 * Address, contact and weekly hours of one shop, read only through
 * tenantDb(shopId). Everything is re-validated on read (resolveContent,
 * resolveQueueSettings), so stored garbage never reaches the page.
 */
export async function loadShopInfo(shopId: ShopId): Promise<ShopInfo> {
  const db = tenantDb(shopId);
  const [branding, settings] = await Promise.all([db.branding.get(), db.queue.getSettings()]);
  const content = resolveContent(branding?.content);
  const queue = resolveQueueSettings(settings);
  return {
    address: content.address ?? null,
    contacts: contactLinks(content),
    hours: queue ? formatWeeklyHours(queue.hours) : null,
    demo: content.demo === true,
  };
}
