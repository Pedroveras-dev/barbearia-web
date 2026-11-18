import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { login } from "@/server/auth/login";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { regularizeShopOwner } from "@/server/platform/onboarding";
import { createShop } from "@/server/platform/shops";

import { shopWithOwner, T0, testPassword } from "./auth-fixtures";

const input = { slug: "barbearia-a", ownerUsername: "dono-a", operator: "teste" };

async function legacyShop() {
  const created = await createShop({ slug: "barbearia-a", name: "Barbearia A (fictícia)" });
  if (!created.ok) throw new Error(created.error.code);
  await tenantDb(created.data.id).haircuts.create({ name: "Corte A1 (exemplo)" });
  return created.data;
}

describe("regularizing a shop created before T05 without an owner", () => {
  it("adds an owner without password plus a setup code, keeping existing data", async () => {
    const shop = await legacyShop();
    const result = await regularizeShopOwner(input, T0);
    if (!result.ok || result.data.status !== "owner_created") throw new Error("expected owner_created");

    const password = testPassword();
    const set = await setPasswordWithToken({ shopId: shop.id, shopSlug: shop.slug, token: result.data.token, newPassword: password, now: T0 });
    expect(set.ok).toBe(true);
    expect((await login({ shopId: shop.id, username: "dono-a", password, now: T0 })).ok).toBe(true);
    expect((await tenantDb(shop.id).haircuts.list()).map((h) => h.name)).toEqual(["Corte A1 (exemplo)"]);
  });

  it("is idempotent: a shop that already has an active owner is left untouched", async () => {
    await legacyShop();
    await regularizeShopOwner(input, T0);
    const again = await regularizeShopOwner(input, T0);
    expect(again).toEqual({ ok: true, data: { status: "already_has_owner" } });
    const counts = await getDb().execute(sql`select (select count(*) from users)::int as users, (select count(*) from password_tokens)::int as codes`);
    expect(counts.rows[0]).toEqual({ users: 1, codes: 1 });
  });

  it("does nothing for shops onboarded normally or missing shops", async () => {
    await shopWithOwner("b");
    expect(await regularizeShopOwner({ ...input, slug: "b" }, T0)).toEqual({ ok: true, data: { status: "already_has_owner" } });
    expect((await regularizeShopOwner({ ...input, slug: "nao-existe" }, T0)).error?.code).toBe("not_found");
  });

  it("requires a valid owner username and the operator", async () => {
    await legacyShop();
    expect((await regularizeShopOwner({ ...input, ownerUsername: "x" }, T0)).error?.code).toBe("invalid_input");
    expect((await regularizeShopOwner({ ...input, operator: " " }, T0)).error?.code).toBe("invalid_input");
  });
});
