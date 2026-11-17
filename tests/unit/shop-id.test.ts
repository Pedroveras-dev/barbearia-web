import { describe, expect, it } from "vitest";

import { isUuid, toShopId } from "@/server/db/shop-id";

describe("shop id", () => {
  it("brands a valid uuid", () => {
    const id = "6f1c2a52-8c1b-4b8e-9a37-0e3a2f6f9d10";
    expect(toShopId(id)).toBe(id);
  });

  it.each(["", "1", "barbearia-a", "6f1c2a52-8c1b-4b8e-9a37-0e3a2f6f9d1"])("rejects %j", (value) => {
    expect(isUuid(value)).toBe(false);
    expect(() => toShopId(value)).toThrow();
  });
});
