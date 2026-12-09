import { afterEach, describe, expect, it, vi } from "vitest";

import { createKeyGate, GateBusyError } from "@/server/protection/key-gate";
import { clientIpFrom, createRateLimiter } from "@/server/protection/rate-limit";
import { contentSecurityPolicy, httpsOrigin, securityHeaders } from "@/server/protection/security-headers";
import { createTtlCache } from "@/server/protection/ttl-cache";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("ttl cache — one database read per shop per TTL (audit C1.1)", () => {
  it("serves from memory until the TTL ends, then reloads", async () => {
    let clock = 0;
    const cache = createTtlCache<string, number>({ ttlMs: 2000, maxEntries: 10, now: () => clock });
    const load = vi.fn(async () => 1);
    await cache.get("a", load);
    clock = 1999;
    await cache.get("a", load);
    expect(load).toHaveBeenCalledTimes(1);
    clock = 2000;
    await cache.get("a", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("1000 simultaneous requests for one shop share a single load (single flight)", async () => {
    const cache = createTtlCache<string, number>({ ttlMs: 2000, maxEntries: 10, now: () => 0 });
    const gate = deferred<number>();
    const load = vi.fn(() => gate.promise);
    const all = Promise.all(Array.from({ length: 1000 }, () => cache.get("a", load)));
    gate.resolve(7);
    expect(new Set(await all)).toEqual(new Set([7]));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keys are separate: shop A never receives shop B's value", async () => {
    const cache = createTtlCache<string, string>({ ttlMs: 2000, maxEntries: 10, now: () => 0 });
    expect(await cache.get("a", async () => "A")).toBe("A");
    expect(await cache.get("b", async () => "B")).toBe("B");
    expect(await cache.get("a", async () => "x")).toBe("A");
  });

  it("invalidate: the next read is fresh, and a load already in flight cannot store a stale value", async () => {
    const cache = createTtlCache<string, string>({ ttlMs: 60_000, maxEntries: 10, now: () => 0 });
    const old = deferred<string>();
    const first = cache.get("a", () => old.promise);
    cache.invalidate("a"); // the barber saved while the old read was running
    const fresh = await cache.get("a", async () => "novo");
    old.resolve("velho");
    expect(await first).toBe("velho");
    expect(fresh).toBe("novo");
    expect(await cache.get("a", async () => "x")).toBe("novo");
  });

  it("errors are never cached", async () => {
    const cache = createTtlCache<string, number>({ ttlMs: 2000, maxEntries: 10, now: () => 0 });
    await expect(cache.get("a", async () => Promise.reject(new Error("db")))).rejects.toThrow("db");
    expect(await cache.get("a", async () => 3)).toBe(3);
  });

  it("TTL 0 disables storing; the size stays bounded", async () => {
    const off = createTtlCache<string, number>({ ttlMs: 0, maxEntries: 10, now: () => 0 });
    const load = vi.fn(async () => 1);
    await off.get("a", load);
    await off.get("a", load);
    expect(load).toHaveBeenCalledTimes(2);
    const bounded = createTtlCache<string, number>({ ttlMs: 1000, maxEntries: 3, now: () => 0 });
    for (const key of ["a", "b", "c", "d", "e"]) await bounded.get(key, async () => 1);
    expect(bounded.size).toBe(3);
  });

  it("TTL can depend on the value (short negative caching)", async () => {
    let clock = 0;
    const cache = createTtlCache<string, string | null>({ ttlMs: (value) => (value === null ? 100 : 1000), maxEntries: 10, now: () => clock });
    const load = vi.fn(async () => null);
    await cache.get("x", load);
    clock = 101;
    await cache.get("x", load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("key gate — a flood on one shop does not take the others' connections (audit C1.3)", () => {
  afterEach(() => vi.useRealTimers());

  it("runs at most maxConcurrent jobs per key and lets other keys run", async () => {
    const gate = createKeyGate({ maxConcurrent: 2, maxQueue: 10, waitMs: 1000 });
    const blockers = [deferred<void>(), deferred<void>()];
    const a1 = gate.run("A", () => blockers[0]!.promise);
    const a2 = gate.run("A", () => blockers[1]!.promise);
    const a3 = gate.run("A", async () => "a3");
    expect(gate.load("A")).toEqual({ running: 2, waiting: 1 });
    expect(await gate.run("B", async () => "b")).toBe("b"); // B is not blocked by A
    blockers[0]!.resolve();
    expect(await a3).toBe("a3");
    blockers[1]!.resolve();
    await Promise.all([a1, a2]);
    expect(gate.load("A")).toEqual({ running: 0, waiting: 0 });
  });

  it("refuses at once when the queue is full, and after the wait limit", async () => {
    vi.useFakeTimers();
    const gate = createKeyGate({ maxConcurrent: 1, maxQueue: 1, waitMs: 500 });
    const block = deferred<void>();
    const running = gate.run("A", () => block.promise);
    const waiting = gate.run("A", async () => "late");
    await expect(gate.run("A", async () => "x")).rejects.toBeInstanceOf(GateBusyError);
    vi.advanceTimersByTime(500);
    await expect(waiting).rejects.toBeInstanceOf(GateBusyError);
    block.resolve();
    await running;
    expect(gate.load("A")).toEqual({ running: 0, waiting: 0 });
  });

  it("releases the slot when a job fails", async () => {
    const gate = createKeyGate({ maxConcurrent: 1, maxQueue: 0, waitMs: 100 });
    await expect(gate.run("A", async () => Promise.reject(new Error("db")))).rejects.toThrow("db");
    expect(await gate.run("A", async () => "ok")).toBe("ok");
  });
});

describe("rate limit per IP and host (audit C1.2)", () => {
  it("allows the limit per minute, refuses beyond it with Retry-After, and resets", () => {
    let clock = 0;
    const limiter = createRateLimiter({ perMinute: 3, maxKeys: 100, now: () => clock });
    for (let i = 0; i < 3; i += 1) expect(limiter.hit("1.2.3.4|a").allowed).toBe(true);
    clock = 15_000;
    expect(limiter.hit("1.2.3.4|a")).toEqual({ allowed: false, retryAfterSeconds: 45 });
    expect(limiter.hit("5.6.7.8|a").allowed).toBe(true); // another client is not blocked
    expect(limiter.hit("1.2.3.4|b").allowed).toBe(true); // nor the same client on another shop
    clock = 60_000;
    expect(limiter.hit("1.2.3.4|a").allowed).toBe(true);
  });

  it("a shared Wi-Fi with 20 phones polling every 30 s stays well under the default (120/min)", () => {
    const limiter = createRateLimiter({ perMinute: 120, maxKeys: 100, now: () => 0 });
    const decisions = Array.from({ length: 20 * 2 }, () => limiter.hit("10.0.0.1|a"));
    expect(decisions.every((d) => d.allowed)).toBe(true);
  });

  it.each([
    [null, null],
    ["", null],
    ["203.0.113.7", "203.0.113.7"],
    ["198.51.100.1, 203.0.113.7", "203.0.113.7"], // right-most: appended by the trusted proxy
    ["2001:DB8::1", "2001:db8::1"],
    ["not-an-ip", null],
    ["203.0.113.7, evil", null],
  ])("client IP from %j → %j", (value, ip) => {
    expect(clientIpFrom(value)).toBe(ip);
  });
});

describe("security headers (audit achado 2, plan C1.5)", () => {
  const base = { cspMode: "report-only" as const, https: true, development: false, mediaOrigin: null, privatePath: false };

  it("sends the fixed headers on every proxied response", () => {
    const headers = securityHeaders(base);
    expect(headers).toMatchObject({
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cross-origin-opener-policy": "same-origin",
    });
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["permissions-policy"]).toContain("geolocation=()");
  });

  it("panel and login never leak their address in Referer", () => {
    expect(securityHeaders({ ...base, privatePath: true })["referrer-policy"]).toBe("no-referrer");
  });

  it("CSP starts as report-only, can be enforced or turned off", () => {
    expect(securityHeaders(base)).toHaveProperty("content-security-policy-report-only");
    expect(securityHeaders(base)).not.toHaveProperty("content-security-policy");
    expect(securityHeaders({ ...base, cspMode: "enforce" })).toHaveProperty("content-security-policy");
    const off = securityHeaders({ ...base, cspMode: "off" });
    expect(Object.keys(off).some((name) => name.startsWith("content-security-policy"))).toBe(false);
  });

  it("the policy forbids framing, plugins, foreign origins and form posts elsewhere", () => {
    const csp = contentSecurityPolicy(base);
    for (const directive of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "default-src 'self'", "connect-src 'self'"]) {
      expect(csp).toContain(directive);
    }
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ ...base, https: false })).not.toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ ...base, development: true })).toContain("'unsafe-eval'");
  });

  it("allows images from the public R2 origin only when it is https", () => {
    expect(contentSecurityPolicy({ ...base, mediaOrigin: httpsOrigin("https://midia.example.test/x") })).toContain("img-src 'self' data: blob: https://midia.example.test");
    expect(httpsOrigin("http://midia.example.test")).toBeNull();
    expect(httpsOrigin("javascript:alert(1)")).toBeNull();
    expect(httpsOrigin(undefined)).toBeNull();
  });
});
