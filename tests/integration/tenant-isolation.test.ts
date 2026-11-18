import { beforeEach, describe, expect, it } from "vitest";

import { tenantDb, type HaircutValues } from "@/server/db/tenant";
import { createShop, findShopBySlug, type PlatformShop } from "@/server/platform/shops";

async function makeShop(slug: string): Promise<PlatformShop> {
  const result = await createShop({ slug, name: `Fictícia ${slug}` });
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

describe("tenantDb isolation between shop A and shop B (real PostgreSQL)", () => {
  let shopA: PlatformShop;
  let shopB: PlatformShop;
  let haircutOfB: { id: string; name: string };

  beforeEach(async () => {
    shopA = await makeShop("barbearia-a");
    shopB = await makeShop("barbearia-b");
    await tenantDb(shopA.id).haircuts.create({ name: "Corte A" });
    haircutOfB = await tenantDb(shopB.id).haircuts.create({ name: "Corte B" });
  });

  it("A lists only its own haircuts", async () => {
    const rows = await tenantDb(shopA.id).haircuts.list();
    expect(rows.map((row) => row.name)).toEqual(["Corte A"]);
    expect(rows.every((row) => row.shopId === shopA.id)).toBe(true);
  });

  it("A cannot read B's haircut by a tampered id", async () => {
    expect(await tenantDb(shopA.id).haircuts.findById(haircutOfB.id)).toBeNull();
    expect(await tenantDb(shopB.id).haircuts.findById(haircutOfB.id)).not.toBeNull();
  });

  it("A cannot update B's haircut", async () => {
    expect(await tenantDb(shopA.id).haircuts.update(haircutOfB.id, { name: "Invadido" })).toBeNull();
    const stillB = await tenantDb(shopB.id).haircuts.findById(haircutOfB.id);
    expect(stillB?.name).toBe("Corte B");
  });

  it("A cannot delete B's haircut", async () => {
    expect(await tenantDb(shopA.id).haircuts.remove(haircutOfB.id)).toBe(false);
    expect(await tenantDb(shopB.id).haircuts.findById(haircutOfB.id)).not.toBeNull();
  });

  it("a forged shopId inside the values is ignored on create", async () => {
    const forged = { name: "Forjado", shopId: shopB.id } as HaircutValues;
    const created = await tenantDb(shopA.id).haircuts.create(forged);
    expect(created.shopId).toBe(shopA.id);
    expect((await tenantDb(shopB.id).haircuts.list()).map((row) => row.name)).toEqual(["Corte B"]);
  });

  it("a forged shopId inside the values cannot move a row on update", async () => {
    const [own] = await tenantDb(shopA.id).haircuts.list();
    if (!own) throw new Error("fixture missing");
    const forged = { name: "Renomeado", shopId: shopB.id } as HaircutValues;
    const updated = await tenantDb(shopA.id).haircuts.update(own.id, forged);
    expect(updated?.shopId).toBe(shopA.id);
  });

  it("malformed ids behave as not found instead of raising a database error", async () => {
    const db = tenantDb(shopA.id);
    expect(await db.haircuts.findById("../barbearia-b")).toBeNull();
    expect(await db.haircuts.update("1 OR 1=1", { name: "x" })).toBeNull();
    expect(await db.haircuts.remove("")).toBe(false);
  });

  it("owner can still update and delete its own haircut", async () => {
    const dbB = tenantDb(shopB.id);
    expect((await dbB.haircuts.update(haircutOfB.id, { name: "Corte B2" }))?.name).toBe("Corte B2");
    expect(await dbB.haircuts.remove(haircutOfB.id)).toBe(true);
    expect(await dbB.haircuts.list()).toEqual([]);
  });
});

describe("platform shop creation (real PostgreSQL)", () => {
  it("rejects a duplicate slug through the database unique constraint", async () => {
    await makeShop("barbearia-a");
    const duplicate = await createShop({ slug: "Barbearia-A", name: "Outra" });
    expect(duplicate).toEqual({ ok: false, error: { code: "slug_taken", message: "Endereço já está em uso" } });
  });

  it("rejects a reserved slug before touching the database", async () => {
    const result = await createShop({ slug: "painel", name: "X" });
    expect(result.ok).toBe(false);
    expect(await findShopBySlug("painel")).toBeNull();
  });
});
