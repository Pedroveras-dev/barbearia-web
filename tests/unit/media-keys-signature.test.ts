import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { isPrivateMasterKeyOf, isPublicKeyOf, newLogoKey, newPublicPhotoKey, privateMasterKey } from "@/server/media/keys";
import { signLocal, verifyLocal } from "@/server/media/local-signature";

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const MEDIA = "33333333-3333-4333-8333-333333333333";

describe("media object keys", () => {
  it("private master key is derived from shop and media id, under the shop prefix", () => {
    expect(privateMasterKey(SHOP_A, MEDIA)).toBe(`shops/${SHOP_A}/originais/${MEDIA}.webp`);
    expect(isPrivateMasterKeyOf(SHOP_A, privateMasterKey(SHOP_A, MEDIA))).toBe(true);
    expect(isPrivateMasterKeyOf(SHOP_B, privateMasterKey(SHOP_A, MEDIA))).toBe(false);
  });

  it("refuses ids that are not lowercase uuids", () => {
    expect(() => privateMasterKey("../x", MEDIA)).toThrow();
    expect(() => privateMasterKey(SHOP_A, "../../etc/passwd")).toThrow();
    expect(() => privateMasterKey(SHOP_A, "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA")).toThrow();
    expect(() => newPublicPhotoKey("shop")).toThrow();
  });

  it("public keys are random (32 hex), new every time, and bound to the shop", () => {
    const first = newPublicPhotoKey(SHOP_A);
    const second = newPublicPhotoKey(SHOP_A);
    expect(first).toMatch(new RegExp(`^shops/${SHOP_A}/vitrine/[0-9a-f]{32}\\.webp$`));
    expect(first).not.toBe(second);
    expect(newLogoKey(SHOP_A)).toMatch(new RegExp(`^shops/${SHOP_A}/logo/[0-9a-f]{32}\\.webp$`));
    expect(isPublicKeyOf(SHOP_A, first)).toBe(true);
    expect(isPublicKeyOf(SHOP_A, newLogoKey(SHOP_A))).toBe(true);
    expect(isPublicKeyOf(SHOP_B, first)).toBe(false);
  });

  it("public key check rejects traversal, private keys and malformed names", () => {
    const hex = "a".repeat(32);
    for (const key of [
      `shops/${SHOP_A}/originais/${MEDIA}.webp`,
      `shops/${SHOP_A}/vitrine/../originais/${MEDIA}.webp`,
      `shops/${SHOP_A}/vitrine/${"A".repeat(32)}.webp`,
      `shops/${SHOP_A}/vitrine/${hex}.png`,
      `shops/${SHOP_A}/vitrine/${hex}.webp/x`,
      `/shops/${SHOP_A}/vitrine/${hex}.webp`,
      `shops/${SHOP_A}//vitrine/${hex}.webp`,
      `shops/${SHOP_A}/vitrine/${"a".repeat(31)}.webp`,
      `shops/${SHOP_A}/vitrine/${hex}.webp\n`,
      "",
    ]) {
      expect(isPublicKeyOf(SHOP_A, key)).toBe(false);
    }
  });
});

describe("local signed URL (HMAC-SHA256 over shop|key|exp)", () => {
  const secret = randomBytes(32).toString("hex");
  const key = `shops/${SHOP_A}/originais/${MEDIA}.webp`;
  const now = new Date("2026-11-22T12:00:00.000Z");

  it("valid before the expiry, invalid at and after it", () => {
    const signed = signLocal({ secret, shopId: SHOP_A, key, now, seconds: 300 });
    expect(signed.expiresAt.toISOString()).toBe("2026-11-22T12:05:00.000Z");
    const check = (at: Date) => verifyLocal({ secret, shopId: SHOP_A, key, exp: String(signed.exp), sig: signed.sig, now: at });
    expect(check(now)).toBe(true);
    expect(check(new Date(signed.expiresAt.getTime() - 1))).toBe(true);
    expect(check(signed.expiresAt)).toBe(false);
    expect(check(new Date(signed.expiresAt.getTime() + 1000))).toBe(false);
  });

  it("tampered signature, key, expiry, shop or secret is invalid", () => {
    const signed = signLocal({ secret, shopId: SHOP_A, key, now, seconds: 300 });
    const base = { secret, shopId: SHOP_A, key, exp: String(signed.exp), sig: signed.sig, now };
    expect(verifyLocal(base)).toBe(true);
    const flipped = (signed.sig[0] === "0" ? "1" : "0") + signed.sig.slice(1);
    expect(verifyLocal({ ...base, sig: flipped })).toBe(false);
    expect(verifyLocal({ ...base, sig: signed.sig.toUpperCase() })).toBe(false);
    expect(verifyLocal({ ...base, sig: signed.sig.slice(0, 63) })).toBe(false);
    expect(verifyLocal({ ...base, key: `shops/${SHOP_A}/originais/${"4".repeat(8)}-3333-4333-8333-333333333333.webp` })).toBe(false);
    expect(verifyLocal({ ...base, exp: String(signed.exp + 60) })).toBe(false);
    expect(verifyLocal({ ...base, exp: `${signed.exp}.0` })).toBe(false);
    expect(verifyLocal({ ...base, shopId: SHOP_B })).toBe(false);
    expect(verifyLocal({ ...base, secret: randomBytes(32).toString("hex") })).toBe(false);
    expect(verifyLocal({ ...base, exp: null })).toBe(false);
    expect(verifyLocal({ ...base, sig: null })).toBe(false);
  });
});
