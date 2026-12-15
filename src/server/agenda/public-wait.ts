import "server-only";

import type { Executor } from "@/server/db/client";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { isOpenAt } from "@/server/queue/opening-hours";

import { resolveAgendaConfig, resolveBarberHours } from "./policy";
import { publicWaitEstimate, type WaitItem } from "./wait-estimate";

/**
 * Calculated wait of the shop now, from the unified queue (read only). Null
 * when the shop does not use the agenda or nobody works now: the public
 * thermometer then keeps the wait typed in the panel.
 */
export async function calculatedWaitNow(shopId: ShopId, now: Date, db?: Executor): Promise<number | null> {
  const store = tenantDb(shopId, db);
  const settings = await store.agenda.getSettings();
  if (!resolveAgendaConfig(settings?.config)) return null;
  const [barbers, open, timeOff] = await Promise.all([
    store.agenda.listBarbers(),
    store.booking.openQueue(),
    store.agenda.listTimeOff(now, new Date(now.getTime() + 1)),
  ]);
  const off = new Set(timeOff.map((t) => t.barberUserId));
  return publicWaitEstimate(
    barbers.map((b) => ({
      working: b.active && !off.has(b.userId) && isOpenAt(resolveBarberHours(b.hours), now),
      items: open
        .filter((r) => r.item.barberUserId === b.userId)
        .map((r): WaitItem => ({ id: r.item.id, state: r.item.state === "in_service" ? "in_service" : "waiting", durationMinutes: r.item.durationMinutes, startedAt: r.item.startedAt, position: r.item.position })),
    })),
    now,
  );
}
