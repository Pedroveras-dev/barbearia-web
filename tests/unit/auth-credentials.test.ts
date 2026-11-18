import { describe, expect, it } from "vitest";

import { checkPasswordPolicy, normalizeUsername, PASSWORD_MAX, PASSWORD_MIN } from "@/server/auth/credentials";

const context = { username: "joao", shopSlug: "navalha" };

describe("normalizeUsername", () => {
  it("trims, lowercases and applies NFKC", () => {
    expect(normalizeUsername("  Joao.Silva ")).toBe("joao.silva");
    expect(normalizeUsername("ＪＯＡＯ")).toBe("joao");
  });

  it("accepts 3–32 chars of a-z 0-9 . _ - starting and ending alphanumeric", () => {
    expect(normalizeUsername("abc")).toBe("abc");
    expect(normalizeUsername("a".repeat(32))).toBe("a".repeat(32));
    expect(normalizeUsername("dono_1")).toBe("dono_1");
  });

  it.each(["ab", "a".repeat(33), ".abc", "abc-", "jo ao", "joão", "a@b.c", ""])("rejects %j", (raw) => {
    expect(normalizeUsername(raw)).toBeNull();
  });
});

describe("checkPasswordPolicy (single-factor, no MFA in Phase 1)", () => {
  const ok = "cavalo correto bateria grampo";

  it("accepts a long passphrase with spaces, Unicode and symbols (paste-friendly)", () => {
    expect(checkPasswordPolicy(ok, context)).toEqual({ ok: true, password: ok });
    expect(checkPasswordPolicy("açaí com tapioca às 7h ✂️", context).ok).toBe(true);
  });

  it(`requires at least ${PASSWORD_MIN} characters, counted as code points after NFKC`, () => {
    expect(checkPasswordPolicy("x".repeat(3) + "y".repeat(PASSWORD_MIN - 4), context)).toMatchObject({ ok: false, reason: "too_short" });
    expect(checkPasswordPolicy("✂️✂️✂️✂️✂️✂️✂️", context)).toMatchObject({ ok: false, reason: "too_short" });
  });

  it(`rejects more than ${PASSWORD_MAX} characters`, () => {
    expect(checkPasswordPolicy("ab".repeat(PASSWORD_MAX), context)).toMatchObject({ ok: false, reason: "too_long" });
  });

  it("imposes no composition rule: lowercase-only passphrase is fine", () => {
    expect(checkPasswordPolicy("umafraselongasemnumeros", context).ok).toBe(true);
  });

  it("rejects a single repeated character and obvious sequences", () => {
    expect(checkPasswordPolicy("a".repeat(20), context)).toMatchObject({ ok: false, reason: "too_common" });
    expect(checkPasswordPolicy("123456789012345", context)).toMatchObject({ ok: false, reason: "too_common" });
    expect(checkPasswordPolicy("abcdefghijklmnop", context)).toMatchObject({ ok: false, reason: "too_common" });
  });

  it("rejects common passwords from the blocklist, case-insensitive", () => {
    expect(checkPasswordPolicy("Senhasenhasenha", context)).toMatchObject({ ok: false, reason: "too_common" });
  });

  it("rejects passwords containing the username or the shop slug", () => {
    expect(checkPasswordPolicy("meu nome é JOAO e pronto", context)).toMatchObject({ ok: false, reason: "contains_context" });
    expect(checkPasswordPolicy("navalha-afiada-demais", context)).toMatchObject({ ok: false, reason: "contains_context" });
  });

  it("returns the NFKC-normalized password that must be hashed", () => {
    const result = checkPasswordPolicy("ﬁ ligatura longa demais", context);
    expect(result).toEqual({ ok: true, password: "fi ligatura longa demais" });
  });
});
