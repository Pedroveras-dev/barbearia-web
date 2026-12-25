import "server-only";

import { resolveContent } from "@/server/branding/content";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { publicRead } from "@/server/protection/public-reads";
import { resolveQueueSettings } from "@/server/queue/opening-hours";
import { signSchedule, type SignSchedule } from "@/server/queue/sign-schedule";

import { contactLinks, formatWeeklyHours, type ContactLink, type DayHours } from "../shop-info";

export type ShopInfo = {
  address: string | null;
  contacts: ContactLink[];
  /** Null when the queue settings are missing or invalid: the hours are omitted, never guessed. */
  hours: DayHours[] | null;
  /** What the live sign says about the hours at `now` (only when `now` was given and the hours are valid). */
  schedule: SignSchedule | null;
  demo: boolean;
};

/**
 * Address, contact and weekly hours of one shop, read only through
 * tenantDb(shopId). Everything is re-validated on read (resolveContent,
 * resolveQueueSettings), so stored garbage never reaches the page.
 */
export async function loadShopInfo(shopId: ShopId, now?: Date): Promise<ShopInfo | null> {
  let branding, settings;
  try {
    // Public read: the shop's own concurrency slots on the public pool (audit plan C1.3).
    [branding, settings] = await publicRead(shopId, (executor) => {
      const db = tenantDb(shopId, executor);
      return Promise.all([db.branding.get(), db.queue.getSettings()]);
    });
  } catch {
    return null; // busy or unavailable: the section is omitted, never filled with guesses
  }
  const content = resolveContent(branding?.content);
  const queue = resolveQueueSettings(settings);
  return {
    address: content.address ?? null,
    contacts: contactLinks(content),
    hours: queue ? formatWeeklyHours(queue.hours) : null,
    schedule: queue && now ? signSchedule(queue.hours, now) : null,
    demo: content.demo === true,
  };
}
