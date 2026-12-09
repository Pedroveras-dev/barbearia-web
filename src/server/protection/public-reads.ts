import "server-only";

import { logger } from "@/lib/logger";
import { processSingleton } from "@/lib/process-singleton";
import { getPublicDb, type Executor } from "@/server/db/client";
import type { ShopId } from "@/server/db/shop-id";

import { getProtectionConfig } from "./config";
import { createKeyGate, isGateBusy, type KeyGate } from "./key-gate";
import { createTtlCache, type TtlCache } from "./ttl-cache";

/**
 * Public reads by visitors (audit plan C1.1 and C1.3). Each one runs inside
 * the shop's own concurrency slots and on the separate public pool, so a
 * flood on one shop waits behind that shop and never takes the connections
 * of other shops, of the panel or of the login. Past the limit the read
 * fails at once (GateBusyError) and the loaders answer "unavailable".
 */
type State = { gate?: KeyGate; queueCache?: TtlCache<ShopId, unknown>; shopCache?: TtlCache<string, unknown>; busyLoggedAt?: Map<string, number> };
/** One per process (src/lib/process-singleton.ts): the panel's invalidation must reach /api/fila. */
const state = processSingleton<State>("public-reads", () => ({}));

function getGate(): KeyGate {
  const config = getProtectionConfig();
  state.gate ??= createKeyGate({ maxConcurrent: config.PUBLIC_READS_PER_SHOP, maxQueue: config.PUBLIC_READ_QUEUE, waitMs: config.PUBLIC_READ_WAIT_MS });
  return state.gate;
}

export function publicRead<T>(shopId: ShopId, work: (db: Executor) => Promise<T>): Promise<T> {
  return getGate().run(shopId, () => work(getPublicDb()));
}

/**
 * Logs a failed public read. A refusal by the shop's limit is expected under a
 * flood, so it is a warning written at most once per shop every 10 s: one line
 * per refused request would fill the disk (an attack on the logs).
 */
export function logPublicReadFailure(area: string, shopId: ShopId, error: unknown): void {
  if (!isGateBusy(error)) {
    logger.error({ area, erro: error instanceof Error ? error.name : "desconhecido" }, "leitura pública indisponível");
    return;
  }
  state.busyLoggedAt ??= new Map();
  const now = performance.now();
  const last = state.busyLoggedAt.get(shopId);
  if (last !== undefined && now - last < 10_000) return;
  state.busyLoggedAt.set(shopId, now);
  if (state.busyLoggedAt.size > 5_000) state.busyLoggedAt.clear();
  logger.warn({ area, shopId }, "limite de leituras públicas da barbearia atingido (pedidos recusados por até 10 s)");
}

/**
 * Raw queue data (settings and last report) of one shop, reused for a short
 * time (C1.1). Only the stored data is cached: the state shown is computed
 * from it with the current server time on every request, so "stale after
 * 120 min" is never delayed by the cache.
 */
export function cachedQueueData<T>(shopId: ShopId, load: () => Promise<T>): Promise<T> {
  state.queueCache ??= createTtlCache<ShopId, unknown>({ ttlMs: getProtectionConfig().PUBLIC_QUEUE_CACHE_MS, maxEntries: 5_000 });
  return state.queueCache.get(shopId, load) as Promise<T>;
}

/** Called right after a queue report or settings change is committed in this process. */
export function invalidateQueueData(shopId: ShopId): void {
  state.queueCache?.invalidate(shopId);
}

/**
 * Shop lookup by host slug (the proxy does it on every request). Unknown
 * slugs are cached for at most 5 s, so a shop created by the platform team
 * appears quickly; existing ones for SHOP_LOOKUP_CACHE_MS.
 */
export function cachedShopLookup<T>(slug: string, load: () => Promise<T | null>): Promise<T | null> {
  if (!state.shopCache) {
    const ttl = getProtectionConfig().SHOP_LOOKUP_CACHE_MS;
    state.shopCache = createTtlCache<string, unknown>({ ttlMs: (value) => (value === null ? Math.min(ttl, 5_000) : ttl), maxEntries: 10_000 });
  }
  return state.shopCache.get(slug, load) as Promise<T | null>;
}

export function invalidateShopLookup(slug: string): void {
  state.shopCache?.invalidate(slug);
}

/** Tests only: forget gates and caches (the integration database is truncated between tests). */
export function resetPublicReadState(): void {
  state.gate = undefined;
  state.queueCache = undefined;
  state.shopCache = undefined;
}
