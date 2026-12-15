import "server-only";

import { calculatedWaitNow } from "@/server/agenda/public-wait";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { cachedQueueData, logPublicReadFailure, publicRead } from "@/server/protection/public-reads";
import { evaluateQueue, type QueueReport } from "@/server/queue/display-state";
import { resolveQueueSettings } from "@/server/queue/opening-hours";

import { toPublicView } from "../format";
import type { PublicQueue } from "../types";

/** What the loader reads; tests replace it to simulate a database failure. */
export type QueueReader = { getSettings(): Promise<unknown>; getStatus(): Promise<unknown>; getCalculatedWait?(): Promise<number | null> };

/**
 * Public thermometer of the shop selected by the host. Read-only: it never
 * writes, so opening, reloading or polling cannot renew the shop's report.
 * `now` is the server clock. No configuration → "unconfigured" (thermometer
 * hidden, Jp 21/11); a read failure → "unavailable", never "Sem fila".
 *
 * With the agenda in use, the wait is the one calculated from the unified
 * queue (Jp, 14/12); the pause typed in the panel still wins while valid.
 */
export async function loadPublicQueue(shopId: ShopId, now: Date, reader?: QueueReader): Promise<PublicQueue> {
  try {
    const data = reader
      ? await readQueue(reader)
      : await cachedQueueData(shopId, () =>
          publicRead(shopId, (db) => readQueue({ ...tenantDb(shopId, db).queue, getCalculatedWait: () => calculatedWaitNow(shopId, now, db) })),
        );
    const settings = resolveQueueSettings(data.settings);
    if (!settings) return { status: "unconfigured" };
    const stored = data.status;
    const manual: QueueReport = isRecord(stored) ? { waitMinutes: stored.waitMinutes, paused: stored.paused, updatedAt: stored.updatedAt } : null;
    const view = evaluateQueue({ settings, report: withCalculatedWait(manual, data.calculated, now), now });
    return { status: "ok", view: toPublicView(view), serverNow: now.toISOString() };
  } catch (error) {
    logPublicReadFailure("fila", shopId, error);
    return { status: "unavailable" };
  }
}

/** A valid pause in the panel keeps deciding; otherwise the calculated wait is a report made now. */
export function withCalculatedWait(manual: QueueReport, calculated: number | null, now: Date): QueueReport {
  if (calculated === null || manual?.paused === true) return manual;
  return { waitMinutes: calculated, paused: false, updatedAt: now };
}

/**
 * Raw stored data only. The audit plan's short cache (C1.1) keeps this, never
 * the computed state: the view is evaluated with `now` on every request (the
 * calculated wait may be up to the cache's 2 s old).
 */
async function readQueue(reader: QueueReader): Promise<{ settings: unknown; status: unknown; calculated: number | null }> {
  const [settings, status, calculated] = await Promise.all([reader.getSettings(), reader.getStatus(), reader.getCalculatedWait?.() ?? Promise.resolve(null)]);
  return { settings, status, calculated };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
