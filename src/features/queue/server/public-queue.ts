import "server-only";

import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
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
export async function loadPublicQueue(shopId: ShopId, now: Date, reader: QueueReader = tenantDb(shopId).queue): Promise<PublicQueue> {
  try {
    const settings = resolveQueueSettings(await reader.getSettings());
    if (!settings) return { status: "unconfigured" };
    const stored = await reader.getStatus();
    const report = isRecord(stored) ? { waitMinutes: stored.waitMinutes, paused: stored.paused, updatedAt: stored.updatedAt } : null;
    const view = evaluateQueue({ settings, report, now });
    return { status: "ok", view: toPublicView(view), serverNow: now.toISOString() };
  } catch (error) {
    // Minimal server log until structured logging (Pino) exists: no shop data, no personal data.
    console.error("[fila] leitura indisponível:", error instanceof Error ? error.name : "erro desconhecido");
    return { status: "unavailable" };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
