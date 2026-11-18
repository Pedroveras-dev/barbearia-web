import { beforeEach, describe, expect, it, vi } from "vitest";

import { count } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { shops } from "@/server/db/schema";
import { tenantDb } from "@/server/db/tenant";
import { createShop } from "@/server/platform/shops";
import { getShopByHost } from "@/server/tenant/resolve";

const ROOT = "barbearia.test";

// getCurrentShop reads the request Host through next/headers; simulate it.
const requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));

async function seedShop(slug: string, haircut: string): Promise<void> {
  const result = await createShop({ slug, name: `Barbearia ${slug.toUpperCase()} (fictícia)` });
  if (!result.ok) throw new Error(result.error.message);
  await tenantDb(result.data.id).haircuts.create({ name: haircut });
}

describe("host → shop resolution with shops A and B (real PostgreSQL)", () => {
  beforeEach(async () => {
    process.env.PLATFORM_ROOT_DOMAIN = ROOT;
    await seedShop("a", "Corte de A");
    await seedShop("b", "Corte de B");
  });

  it("each host receives its own shop and its own data, alternating A/B", async () => {
    for (const [host, name, haircut] of [
      ["a.barbearia.test", "Barbearia A (fictícia)", "Corte de A"],
      ["b.barbearia.test", "Barbearia B (fictícia)", "Corte de B"],
      ["A.barbearia.test:3000", "Barbearia A (fictícia)", "Corte de A"],
      ["b.barbearia.test", "Barbearia B (fictícia)", "Corte de B"],
    ] as const) {
      const shop = await getShopByHost(host, ROOT);
      expect(shop?.name).toBe(name);
      if (!shop) throw new Error(`no shop for ${host}`);
      const haircuts = await tenantDb(shop.id).haircuts.list();
      expect(haircuts.map((row) => row.name)).toEqual([haircut]);
    }
  });

  it.each([
    "c.barbearia.test", // well-formed but not registered
    "a.barbearia.test.evil.tld",
    "evilbarbearia.test",
    "x.a.barbearia.test",
    "barbearia.test", // platform host is not a shop
    "www.barbearia.test",
    "painel.barbearia.test",
    "",
  ])("resolves no shop for %j", async (host) => {
    expect(await getShopByHost(host, ROOT)).toBeNull();
  });

  it("resolution never writes (shops count unchanged after unknown lookups)", async () => {
    const countShops = async () => (await getDb().select({ total: count() }).from(shops))[0]?.total;
    const before = await countShops();
    expect(await getShopByHost("nova.barbearia.test", ROOT)).toBeNull();
    expect(await getShopByHost("nova.barbearia.test", ROOT)).toBeNull();
    expect(await countShops()).toBe(before);
  });

  describe("getCurrentShop (page-level re-check of Host vs internal segment)", () => {
    it("accepts the segment only when it equals the request host", async () => {
      const { getCurrentShop } = await import("@/features/shops");
      requestHeaders.set("host", "a.barbearia.test");
      expect((await getCurrentShop("a.barbearia.test"))?.slug).toBe("a");
      expect(await getCurrentShop("b.barbearia.test")).toBeNull(); // tampered segment
      expect(await getCurrentShop("%E0%A4%A")).toBeNull();
    });

    it("ignores forged tenant/forwarded headers", async () => {
      const { getCurrentShop } = await import("@/features/shops");
      requestHeaders.set("host", "a.barbearia.test");
      requestHeaders.set("x-forwarded-host", "b.barbearia.test");
      requestHeaders.set("x-shop-id", "00000000-0000-4000-8000-000000000000");
      expect((await getCurrentShop("a.barbearia.test"))?.slug).toBe("a");
      expect(await getCurrentShop("b.barbearia.test")).toBeNull();
    });

    it("platform host cannot open a shop through the internal segment", async () => {
      const { getCurrentShop } = await import("@/features/shops");
      requestHeaders.set("host", "barbearia.test");
      expect(await getCurrentShop("a.barbearia.test")).toBeNull();
    });
  });
});
