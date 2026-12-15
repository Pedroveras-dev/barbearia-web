import { describe, expect, it } from "vitest";

import { parseAuthConfig } from "@/server/auth/config";
import { isSameOriginRequest } from "@/server/auth/origin";
import { generateToken, hashToken, isWellFormedToken } from "@/server/auth/tokens";

describe("isSameOriginRequest (mutations)", () => {
  it("accepts an Origin whose host:port equals the Host header", () => {
    expect(isSameOriginRequest("http://a.barbearia.test:3000", "a.barbearia.test:3000")).toBe(true);
    expect(isSameOriginRequest("https://a.barbearia.test", "A.barbearia.test")).toBe(true);
  });

  it.each([
    ["missing Origin", null, "a.barbearia.test"],
    ["opaque Origin", "null", "a.barbearia.test"],
    ["other shop", "https://b.barbearia.test", "a.barbearia.test"],
    ["other site", "https://evil.example", "a.barbearia.test"],
    ["misleading suffix", "https://a.barbearia.test.evil.tld", "a.barbearia.test"],
    ["different port", "http://a.barbearia.test:4000", "a.barbearia.test:3000"],
    ["missing Host", "https://a.barbearia.test", null],
    ["garbage Origin", "not a url", "a.barbearia.test"],
  ])("rejects %s", (_label, origin, host) => {
    expect(isSameOriginRequest(origin, host)).toBe(false);
  });
});

describe("tokens", () => {
  it("generates 256-bit base64url tokens that are unique and well formed", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(isWellFormedToken(a)).toBe(true);
    expect(a).toHaveLength(43);
  });

  it("stores only a SHA-256 hex digest", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it.each(["", "short", "x".repeat(43) + "=", "a".repeat(42) + "!"])("rejects malformed %j", (value) => {
    expect(isWellFormedToken(value)).toBe(false);
  });
});

describe("parseAuthConfig", () => {
  it("uses the initial decisions as defaults", () => {
    expect(parseAuthConfig({ NODE_ENV: "production" })).toEqual({
      sessionAbsoluteMinutes: 480,
      sessionIdleMinutes: 60,
      loginMaxFailures: 5,
      loginWindowMinutes: 15,
      loginLockMinutes: 15,
      passwordTokenMinutes: 15,
      cookieSecure: true,
      secondFactorKey: null,
    });
  });

  it("two-step verification key: optional, only 64 hex characters", () => {
    expect(parseAuthConfig({ AUTH_SECOND_FACTOR_KEY: "ab".repeat(32) }).secondFactorKey).toBe("ab".repeat(32));
    expect(() => parseAuthConfig({ AUTH_SECOND_FACTOR_KEY: "curta" })).toThrow(/AUTH_SECOND_FACTOR_KEY/);
  });

  it("accepts overrides", () => {
    expect(parseAuthConfig({ NODE_ENV: "development", AUTH_SESSION_IDLE_MINUTES: "5", AUTH_COOKIE_SECURE: "false" })).toMatchObject({
      sessionIdleMinutes: 5,
      cookieSecure: false,
    });
  });

  it("refuses insecure cookies in production", () => {
    expect(() => parseAuthConfig({ NODE_ENV: "production", AUTH_COOKIE_SECURE: "false" })).toThrow(/AUTH_COOKIE_SECURE/);
  });

  it("refuses non-positive or idle > absolute durations", () => {
    expect(() => parseAuthConfig({ AUTH_LOGIN_MAX_FAILURES: "0" })).toThrow();
    expect(() => parseAuthConfig({ AUTH_SESSION_IDLE_MINUTES: "600" })).toThrow();
  });
});
