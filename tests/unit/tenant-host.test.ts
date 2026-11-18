import { describe, expect, it } from "vitest";

import { classifyHost, normalizeHost } from "@/server/tenant/host";

const ROOT = "barbearia.test";

describe("normalizeHost", () => {
  it.each([
    ["a.barbearia.test", "a.barbearia.test"],
    ["A.Barbearia.TEST", "a.barbearia.test"],
    ["a.barbearia.test:3000", "a.barbearia.test"],
    ["  a.barbearia.test  ", "a.barbearia.test"],
  ])("normalizes %j", (raw, expected) => {
    expect(normalizeHost(raw)).toBe(expected);
  });

  it.each([
    null,
    "",
    "a.barbearia.test.", // trailing dot (D-T11)
    "a.barbearia.test:0",
    "a.barbearia.test:65536",
    "a.barbearia.test:abc",
    "a.barbearia.test:",
    "user@a.barbearia.test",
    "[::1]:3000",
    "a..barbearia.test",
    "bárbara.barbearia.test",
    "a_b.barbearia.test",
    "a.barbearia.test/evil",
    `${"a".repeat(64)}.barbearia.test`,
    `${"a.".repeat(127)}test`, // > 253 chars
  ])("rejects %j", (raw) => {
    expect(normalizeHost(raw)).toBeNull();
  });
});

describe("classifyHost", () => {
  it("treats the root and www as the platform", () => {
    expect(classifyHost("barbearia.test", ROOT)).toEqual({ kind: "platform" });
    expect(classifyHost("www.barbearia.test", ROOT)).toEqual({ kind: "platform" });
  });

  it("maps A and B to their own slug", () => {
    expect(classifyHost("a.barbearia.test", ROOT)).toEqual({ kind: "tenant", host: "a.barbearia.test", slug: "a" });
    expect(classifyHost("b.barbearia.test", ROOT)).toEqual({ kind: "tenant", host: "b.barbearia.test", slug: "b" });
  });

  it.each([
    "a.barbearia.test.evil.tld", // misleading suffix
    "evilbarbearia.test", // root as a bare suffix
    "a.evilbarbearia.test",
    "x.a.barbearia.test", // deeper subdomain
    "barbearia.test.evil.tld",
    "localhost",
  ])("rejects foreign or misleading host %s", (host) => {
    expect(classifyHost(host, ROOT)).toEqual({ kind: "unknown" });
  });

  it.each(["api", "painel", "admin", "app", "status", "mail", "operador"])(
    "rejects reserved subdomain %s",
    (slug) => {
      expect(classifyHost(`${slug}.${ROOT}`, ROOT)).toEqual({ kind: "unknown" });
    },
  );

  it("rejects a null host", () => {
    expect(classifyHost(null, ROOT)).toEqual({ kind: "unknown" });
  });
});
