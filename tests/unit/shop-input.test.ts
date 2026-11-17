import { describe, expect, it } from "vitest";

import { createShopInputSchema, shopSlugSchema } from "@/server/platform/shop-input";

describe("shopSlugSchema", () => {
  it("normalizes case and surrounding spaces", () => {
    expect(shopSlugSchema.parse("  Barbearia-Centro ")).toBe("barbearia-centro");
  });

  it.each(["www", "api", "painel", "admin", "app", "status"])("rejects guide-reserved slug %s", (slug) => {
    expect(shopSlugSchema.safeParse(slug).success).toBe(false);
  });

  it.each(["-abc", "abc-", "ab", "a_b_c", "barbearia.a", "barbeária", "a".repeat(64)])(
    "rejects invalid DNS label %s",
    (slug) => {
      expect(shopSlugSchema.safeParse(slug).success).toBe(false);
    },
  );

  it("accepts a 63-char label", () => {
    expect(shopSlugSchema.safeParse("a".repeat(63)).success).toBe(true);
  });
});

describe("createShopInputSchema", () => {
  it("requires a non-empty name", () => {
    expect(createShopInputSchema.safeParse({ slug: "barbearia-a", name: "   " }).success).toBe(false);
  });

  it("drops unknown fields such as a forged id", () => {
    const parsed = createShopInputSchema.parse({ slug: "barbearia-a", name: "A", id: "x" });
    expect(parsed).toEqual({ slug: "barbearia-a", name: "A" });
  });
});
