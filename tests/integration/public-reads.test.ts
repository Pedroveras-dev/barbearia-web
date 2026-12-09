import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { loadCatalog } from "@/features/haircuts/server/catalog";
import { loadPublicQueue } from "@/features/queue/server/public-queue";
import { tenantDb } from "@/server/db/tenant";
import { setQueueSettings } from "@/server/platform/queue-settings";
import { createShop } from "@/server/platform/shops";
import { publicRead } from "@/server/protection/public-reads";
import { reportQueue } from "@/server/queue/report";
import { getShopByHost } from "@/server/tenant/resolve";

import { shopWithOwner, signIn, T0 } from "./auth-fixtures";

// Audit of 04/12 (achado 3) and plan C1.1/C1.3, with the default limits:
// queue data reused for 2 s, 3 public reads per shop at once, 20 waiting.
const alwaysOpen = JSON.parse(readFileSync("scripts/queue/sempre-aberta.json", "utf8"));
const ROOT = "barbearia.test";

async function openShop(slug: string) {
  const shop = await shopWithOwner(slug);
  expect((await setQueueSettings({ slug, data: alwaysOpen, operator: "teste" }, T0)).ok).toBe(true);
  return shop;
}

const waitOf = async (shopId: Parameters<typeof loadPublicQueue>[0]) => {
  const queue = await loadPublicQueue(shopId, T0);
  return queue.status === "ok" && "waitMinutes" in queue.view ? queue.view.waitMinutes : queue.status;
};

describe("public reads under load (real PostgreSQL)", () => {
  it("queue cache: a write outside the panel waits for the TTL, but a barber's report shows at once", async () => {
    const a = await openShop("a");
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 25, paused: false, updatedAt: T0 });
    expect(await waitOf(a.id)).toBe(25);

    // Written behind the application's back (e.g. a CLI): the cached read is still served for up to 2 s.
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 40, paused: false, updatedAt: T0 });
    expect(await waitOf(a.id)).toBe(25);

    // The panel's report invalidates the shop's cached data in the same process.
    const { session } = await signIn(a.id, a.owner, a.ownerPassword);
    const saved = await reportQueue(session, { kind: "wait", waitMinutes: 10 }, 2, T0);
    expect(saved.ok).toBe(true);
    expect(await waitOf(a.id)).toBe(10);
  });

  it("the cache never mixes shops", async () => {
    const a = await openShop("a");
    const b = await openShop("b");
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 25, paused: false, updatedAt: T0 });
    await tenantDb(b.id).queue.saveStatus({ waitMinutes: 70, paused: false, updatedAt: T0 });
    expect([await waitOf(a.id), await waitOf(b.id), await waitOf(a.id)]).toEqual([25, 70, 25]);
  });

  it("a flooded shop answers 'unavailable' at once, and another shop is not slowed down", async () => {
    const a = await openShop("a");
    const b = await openShop("b");
    // Hold all of A's slots (3 running + 20 waiting), as a flood of A's pages would.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const flood = Array.from({ length: 23 }, () => publicRead(a.id, () => held));

    const startedAt = Date.now();
    expect(await loadCatalog(a.id, { categoria: null })).toEqual({ status: "unavailable" });
    expect(await loadPublicQueue(a.id, T0)).toEqual({ status: "unavailable" });
    expect(Date.now() - startedAt).toBeLessThan(1_000); // refused at once, not after waiting

    expect((await loadCatalog(b.id, { categoria: null })).status).toBe("ok");
    expect((await loadPublicQueue(b.id, T0)).status).toBe("ok");

    release();
    await Promise.all(flood);
    expect((await loadCatalog(a.id, { categoria: null })).status).toBe("ok");
  });

  it("shop lookup is cached, but a shop created in this process is found at once", async () => {
    expect(await getShopByHost(`nova.${ROOT}`, ROOT)).toBeNull(); // cached as unknown
    const created = await createShop({ slug: "nova", name: "Barbearia Nova (fictícia)" });
    expect(created.ok).toBe(true);
    expect((await getShopByHost(`nova.${ROOT}`, ROOT))?.slug).toBe("nova");
  });
});
