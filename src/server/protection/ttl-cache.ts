/**
 * Small in-process cache with expiry and single flight (audit plan C1.1).
 * Pure: the clock is injected. The default clock is monotonic
 * (performance.now): it only measures elapsed time, never jumps with the
 * wall clock, and is allowed while Next.js prerenders (Date.now is not).
 * Concurrent `get` calls for the same key share one load; errors are never cached; `invalidate` makes a load already in
 * flight unable to store its (now stale) result. Bounded: the oldest entries
 * are evicted past `maxEntries`. One instance per process: with more than one
 * replica, each keeps its own copy (docs/claude/SEGURANCA.md).
 */
export type TtlCache<K, V> = {
  get(key: K, load: () => Promise<V>): Promise<V>;
  invalidate(key: K): void;
  clear(): void;
  readonly size: number;
};

type Entry<V> = { value: V; expiresAt: number };

export function createTtlCache<K, V>(options: {
  ttlMs: number | ((value: V) => number);
  maxEntries: number;
  now?: () => number;
}): TtlCache<K, V> {
  const now = options.now ?? (() => performance.now());
  const entries = new Map<K, Entry<V>>();
  const inflight = new Map<K, { generation: number; promise: Promise<V> }>();
  const generations = new Map<K, number>();
  const ttlOf = (value: V) => (typeof options.ttlMs === "function" ? options.ttlMs(value) : options.ttlMs);
  const generationOf = (key: K) => generations.get(key) ?? 0;

  function store(key: K, value: V): void {
    const ttl = ttlOf(value);
    if (!(ttl > 0)) return;
    entries.delete(key);
    entries.set(key, { value, expiresAt: now() + ttl });
    while (entries.size > options.maxEntries) {
      const oldest = entries.keys().next();
      if (oldest.done) break;
      entries.delete(oldest.value);
    }
  }

  return {
    get(key, load) {
      const hit = entries.get(key);
      if (hit && hit.expiresAt > now()) return Promise.resolve(hit.value);
      if (hit) entries.delete(key);
      const running = inflight.get(key);
      if (running && running.generation === generationOf(key)) return running.promise;

      const generation = generationOf(key);
      const promise = load().then(
        (value) => {
          if (generationOf(key) === generation) store(key, value);
          return value;
        },
        (error: unknown) => {
          throw error;
        },
      );
      const tracked = promise.finally(() => {
        if (inflight.get(key)?.promise === tracked) inflight.delete(key);
      });
      inflight.set(key, { generation, promise: tracked });
      return tracked;
    },
    invalidate(key) {
      entries.delete(key);
      generations.set(key, generationOf(key) + 1);
      inflight.delete(key);
    },
    clear() {
      entries.clear();
      inflight.clear();
      generations.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
