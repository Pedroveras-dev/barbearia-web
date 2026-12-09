import { isIP } from "node:net";

/**
 * Request limit per client IP and host (audit plan C1.2). Fixed one-minute
 * windows, in process memory, bounded. Pure: the clock is injected.
 *
 * The client IP is trusted ONLY from a header that the reverse proxy sets and
 * overwrites (TRUSTED_CLIENT_IP_HEADER, e.g. "x-real-ip"). Without that
 * configuration there is no per-IP limit at all: limiting by shop alone would
 * let one person block a shop for everybody (docs/claude/SEGURANCA.md).
 */
export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export type RateLimiter = { hit(key: string): RateDecision; clear(): void };

export function createRateLimiter(options: { perMinute: number; maxKeys: number; now?: () => number }): RateLimiter {
  const now = options.now ?? (() => performance.now()); // monotonic: only elapsed time matters
  const windows = new Map<string, { start: number; count: number }>();
  const WINDOW_MS = 60_000;

  return {
    hit(key) {
      const at = now();
      const current = windows.get(key);
      if (!current || at - current.start >= WINDOW_MS) {
        windows.delete(key);
        windows.set(key, { start: at, count: 1 });
        while (windows.size > options.maxKeys) {
          const oldest = windows.keys().next();
          if (oldest.done) break;
          windows.delete(oldest.value);
        }
        return { allowed: true };
      }
      current.count += 1;
      if (current.count <= options.perMinute) return { allowed: true };
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.start + WINDOW_MS - at) / 1000)) };
    },
    clear() {
      windows.clear();
    },
  };
}

/**
 * Client IP from the trusted header: the right-most valid address of a list
 * (the one the closest trusted proxy appended), never a value the client
 * could have put first. Returns null when there is nothing trustworthy.
 */
export function clientIpFrom(value: string | null): string | null {
  if (!value) return null;
  const candidates = value.split(",").map((part) => part.trim()).filter(Boolean);
  const last = candidates.at(-1);
  if (!last || last.length > 45) return null;
  return isIP(last) ? last.toLowerCase() : null;
}
