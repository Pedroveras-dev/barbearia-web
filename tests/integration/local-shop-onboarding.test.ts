import { sql } from "drizzle-orm";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { onboardShop as onboardFromTool } from "../../scripts/local/shop.mjs";
import { login } from "@/server/auth/login";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { getDb } from "@/server/db/client";
import { toShopId } from "@/server/db/shop-id";
import { onboardShop as onboardFromPlatform } from "@/server/platform/onboarding";

import { T0, testPassword } from "./auth-fixtures";

/**
 * The packaged installer creates the shop with plain SQL (no tsx on the
 * shop's machine). This keeps it equivalent to the platform's onboarding:
 * the setup code must work in the real sign-up flow, and the rows and the
 * audit trail must be the ones `npm run shop:create` writes.
 */
let client: pg.Client;

beforeEach(async () => {
  client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});

afterEach(async () => {
  await client.end();
});

async function snapshot(shopId: string) {
  const result = await getDb().execute(sql`
    select
      (select json_agg(json_build_object('username', username, 'role', role, 'active', active, 'hasPassword', password_hash is not null)) from users where shop_id = ${shopId}) as users,
      (select json_agg(json_build_object('purpose', purpose, 'consumed', consumed_at is not null)) from password_tokens where shop_id = ${shopId}) as tokens,
      (select json_agg(json_build_object('actor', actor_type, 'label', actor_label, 'action', action, 'reason', reason, 'target', target_user_id is not null) order by action) from audit_events where shop_id = ${shopId}) as audit
  `);
  return result.rows[0];
}

describe("on-premise shop onboarding (tools/shop.mjs)", () => {
  it("creates a shop whose setup code works in the platform's sign-up and login", async () => {
    const created = await onboardFromTool(client, { slug: "barbearia-local", name: "Barbearia Local", owner: "dono" }, { now: T0, operator: "teste" });
    const shopId = toShopId(created.shopId);
    const password = testPassword();

    const set = await setPasswordWithToken({ shopId, shopSlug: "barbearia-local", token: created.token, newPassword: password, now: T0 });
    expect(set).toEqual({ ok: true, data: { username: "dono" } });
    expect((await login({ shopId, username: "dono", password, now: T0 })).ok).toBe(true);
    // The code is single use.
    expect((await setPasswordWithToken({ shopId, shopSlug: "barbearia-local", token: created.token, newPassword: password, now: T0 })).ok).toBe(false);
  });

  it("writes the same rows and audit trail as the platform's onboarding", async () => {
    const tool = await onboardFromTool(client, { slug: "barbearia-a", name: "A", owner: "dono" }, { now: T0, operator: "teste" });
    const platform = await onboardFromPlatform({ slug: "barbearia-b", name: "B", ownerUsername: "dono", operator: "teste" }, T0);
    if (!platform.ok) throw new Error(platform.error.code);
    expect(await snapshot(tool.shopId)).toEqual(await snapshot(platform.data.shop.id));
  });

  it("refuses a slug already in use and leaves nothing behind", async () => {
    await onboardFromTool(client, { slug: "barbearia-a", name: "A", owner: "dono" }, { now: T0 });
    await expect(onboardFromTool(client, { slug: "barbearia-a", name: "Outra", owner: "outro" }, { now: T0 })).rejects.toThrow(/em uso/);
    const counts = await getDb().execute(sql`select (select count(*) from shops)::int as shops, (select count(*) from users)::int as users`);
    expect(counts.rows[0]).toEqual({ shops: 1, users: 1 });
  });
});
