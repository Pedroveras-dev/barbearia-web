import "server-only";

import { logger } from "@/lib/logger";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { cachedQueueData, publicRead } from "@/server/protection/public-reads";
import { evaluateQueue } from "@/server/queue/display-state";
import { resolveQueueSettings } from "@/server/queue/opening-hours";

import { toPublicView } from "../format";
import type { PublicQueue } from "../types";

/** What the loader reads; tests replace it to simulate a database failure. */
export type QueueReader = { getSettings(): Promise<unknown>; getStatus(): Promise<unknown> };

/**
 * Public thermometer of the shop selected by the host. Read-only: it never
 * writes, so opening, reloading or polling cannot renew the shop's report.
 * `now` is the server clock. No configuration → "unconfigured" (thermometer
 * hidden, Jp 21/11); a read failure → "unavailable", never "Sem fila".
 */
export async function loadPublicQueue(shopId: ShopId, now: Date, reader?: QueueReader): Promise<PublicQueue> {
  try {
    const data = reader ? await readQueue(reader) : await cachedQueueData(shopId, () => publicRead(shopId, (db) => readQueue(tenantDb(shopId, db).queue)));
    const settings = resolveQueueSettings(data.settings);
    if (!settings) return { status: "unconfigured" };
    const stored = data.status;
    const report = isRecord(stored) ? { waitMinutes: stored.waitMinutes, paused: stored.paused, updatedAt: stored.updatedAt } : null;
    const view = evaluateQueue({ settings, report, now });
    return { status: "ok", view: toPublicView(view), serverNow: now.toISOString() };
  } catch (error) {
    logger.error({ area: "fila", erro: error instanceof Error ? error.name : "desconhecido" }, "leitura pública da fila indisponível");
    return { status: "unavailable" };
  }
}

/**
 * Raw stored data only. The audit plan's short cache (C1.1) keeps this, never
 * the computed state: the view is evaluated with `now` on every request.
 */
async function readQueue(reader: QueueReader): Promise<{ settings: unknown; status: unknown }> {
  const [settings, status] = await Promise.all([reader.getSettings(), reader.getStatus()]);
  return { settings, status };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
