import "server-only";

import { can } from "@/server/auth/permissions";
import type { AuthSession } from "@/server/auth/types";
import type { ShopId } from "@/server/db/shop-id";
import { REMINDER_AFTER_MS } from "@/server/queue/display-state";
import { loadPanelQueue, type PanelQueue } from "@/server/queue/report";

import type { PanelQueueDto } from "../contracts";
import { toPublicView } from "../format";

/** Private panel data for the owner/barber of the shop (dates as ISO strings). */
export function toPanelDto(panel: PanelQueue, now: Date): PanelQueueDto {
  const saved = panel.saved;
  return {
    configured: panel.configured,
    saved: saved
      ? { waitMinutes: saved.waitMinutes, paused: saved.paused, updatedAt: saved.updatedAt.toISOString(), revision: saved.revision }
      : null,
    revision: panel.revision,
    view: panel.view ? toPublicView(panel.view, panel.calculatedInUse) : null,
    calculatedNow: panel.calculatedNow,
    reminderDue: panel.reminderDue,
    reminderAt: saved && !panel.calculatedInUse ? new Date(saved.updatedAt.getTime() + REMINDER_AFTER_MS).toISOString() : null,
    serverNow: now.toISOString(),
  };
}

export async function getPanelQueue(shopId: ShopId, now: Date): Promise<PanelQueueDto> {
  return toPanelDto(await loadPanelQueue(shopId, now), now);
}

/** Panel data only for a role that operates the queue (owner and barber, DECISOES §3); null otherwise. */
export async function getPanelQueueFor(session: AuthSession, now: Date): Promise<PanelQueueDto | null> {
  return can(session.role, "queue.operate") ? getPanelQueue(session.shopId, now) : null;
}
