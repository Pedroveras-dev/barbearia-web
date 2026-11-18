import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { setPasswordWithToken } from "@/server/auth/password-tokens";
import {
  createBarber,
  deactivateUser,
  issueBarberReset,
  listStaff,
  revokeStaffSessions,
} from "@/server/auth/staff";
import { getDb } from "@/server/db/client";

import { shopWithOwner, signIn, T0, testPassword, type TestShop } from "./auth-fixtures";

async function barberOf(shop: TestShop, username = "barbeiro") {
  const owner = await signIn(shop.id, shop.owner, shop.ownerPassword);
  const created = await createBarber(owner.session, username, T0);
  if (!created.ok) throw new Error(created.error.code);
  const password = testPassword();
  await setPasswordWithToken({ shopId: shop.id, shopSlug: shop.slug, token: created.data.token, newPassword: password, now: T0 });
  const barber = await signIn(shop.id, username, password);
  return { owner, barber, barberId: created.data.userId };
}

describe("owner-only staff actions (real PostgreSQL)", () => {
  it("a barber cannot run any owner action", async () => {
    const a = await shopWithOwner("a");
    const { owner, barber } = await barberOf(a);
    for (const result of [
      await listStaff(barber.session),
      await createBarber(barber.session, "novo", T0),
      await deactivateUser(barber.session, owner.session.userId, T0),
      await revokeStaffSessions(barber.session, owner.session.userId, T0),
      await issueBarberReset(barber.session, barber.session.userId, T0),
    ]) {
      expect(result.ok ? "ok" : result.error.code).toBe("forbidden");
    }
  });

  it("a tampered role in the session object is not trusted", async () => {
    const a = await shopWithOwner("a");
    const { barber } = await barberOf(a);
    const forged = { ...barber.session, role: "owner" as const };
    expect((await createBarber(forged, "novo", T0)).error?.code).toBe("forbidden");
  });

  it("users of another shop and tampered ids behave as missing", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    const { barberId: barberOfB } = await barberOf(b);
    const ownerA = await signIn(a.id, "dono", a.ownerPassword);
    for (const target of [barberOfB, "not-a-uuid", "00000000-0000-0000-0000-000000000000"]) {
      expect((await deactivateUser(ownerA.session, target, T0)).error?.code).toBe("not_found");
      expect((await revokeStaffSessions(ownerA.session, target, T0)).error?.code).toBe("not_found");
    }
    // A forged session pointing at shop B with A's user is rejected by the actor re-check.
    const forged = { ...ownerA.session, shopId: b.id };
    expect((await deactivateUser(forged, barberOfB, T0)).error?.code).toBe("forbidden");
  });

  it("lists only the shop's own staff, without hashes", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    await barberOf(b, "so-de-b");
    const { owner } = await barberOf(a);
    const list = await listStaff(owner.session);
    expect(list.ok && list.data.map((m) => m.username)).toEqual(["barbeiro", "dono"]);
    expect(JSON.stringify(list)).not.toContain("argon2");
  });

  it("rejects duplicate usernames within a shop", async () => {
    const a = await shopWithOwner("a");
    const owner = await signIn(a.id, "dono", a.ownerPassword);
    expect((await createBarber(owner.session, "Dono", T0)).error?.code).toBe("username_taken");
  });
});

/** Second owner created as a technical (platform) operation: the panel cannot create owners. */
async function secondOwner(shop: TestShop, username = "socio") {
  const { owner, barber, barberId } = await barberOf(shop, username);
  await getDb().execute(sql`update users set role = 'owner' where id = ${barberId}`);
  return { first: owner, second: { ...barber, session: { ...barber.session, role: "owner" as const } }, secondId: barberId };
}

describe("owners cannot administer other owners (pending decision on multiple owners)", () => {
  it("denies deactivating, revoking sessions or issuing codes for another owner, and for themselves", async () => {
    const a = await shopWithOwner("a");
    const { first, second, secondId } = await secondOwner(a);
    for (const [actor, target] of [
      [first.session, secondId],
      [second.session, first.session.userId],
      [first.session, first.session.userId],
    ] as const) {
      expect((await deactivateUser(actor, target, T0)).error?.code).toBe("forbidden");
      expect((await revokeStaffSessions(actor, target, T0)).error?.code).toBe("forbidden");
      expect((await issueBarberReset(actor, target, T0)).error?.code).toBe("forbidden");
    }
    const owners = await getDb().execute(sql`select count(*)::int as n from users where shop_id = ${a.id} and role = 'owner' and active`);
    expect(owners.rows[0]).toEqual({ n: 2 });
  });

  it("two owners deactivating each other concurrently are both denied; both stay active", async () => {
    for (let round = 0; round < 3; round++) {
      await getDb().execute(sql`TRUNCATE TABLE shops RESTART IDENTITY CASCADE`);
      const a = await shopWithOwner("a");
      const { first, second, secondId } = await secondOwner(a);
      const results = await Promise.all([
        deactivateUser(first.session, secondId, T0),
        deactivateUser(second.session, first.session.userId, T0),
      ]);
      expect(results.map((r) => r.error?.code)).toEqual(["forbidden", "forbidden"]);
      const active = await getDb().execute(sql`select count(*)::int as n from users where shop_id = ${a.id} and role = 'owner' and active`);
      expect(active.rows[0]).toEqual({ n: 2 });
    }
  });
});

describe("the database never leaves a shop without an active owner", () => {
  it("rejects deactivating, demoting or deleting the only active owner, by any path", async () => {
    const a = await shopWithOwner("a");
    for (const statement of [
      sql`update users set active = false where shop_id = ${a.id} and role = 'owner'`,
      sql`update users set role = 'barber' where shop_id = ${a.id} and role = 'owner'`,
      sql`delete from users where shop_id = ${a.id} and role = 'owner'`,
    ]) {
      await expect(getDb().execute(statement)).rejects.toThrow();
    }
  });

  it("holds under concurrency: two technical deactivations of two owners leave exactly one", async () => {
    const a = await shopWithOwner("a");
    const { first, secondId } = await secondOwner(a);
    const deactivate = (id: string) =>
      getDb().transaction(async (tx) => {
        await tx.execute(sql`update users set active = false where id = ${id}`);
        await tx.execute(sql`select pg_sleep(0.05)`);
      });
    const results = await Promise.allSettled([deactivate(first.session.userId), deactivate(secondId)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const active = await getDb().execute(sql`select count(*)::int as n from users where shop_id = ${a.id} and role = 'owner' and active`);
    expect(active.rows[0]).toEqual({ n: 1 });
  });
});

describe("audit trail", () => {
  it("is append-only and never stores codes", async () => {
    const a = await shopWithOwner("a");
    const owner = await signIn(a.id, "dono", a.ownerPassword);
    const created = await createBarber(owner.session, "barbeiro", T0);
    if (!created.ok) throw new Error(created.error.code);

    const rows = await getDb().execute(sql`select * from audit_events where shop_id = ${a.id}`);
    expect(rows.rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(["shop.onboarded", "password.set", "user.created", "password_token.issued"]),
    );
    expect(JSON.stringify(rows.rows)).not.toContain(created.data.token);
    await expect(getDb().execute(sql`update audit_events set reason = 'x'`)).rejects.toThrow();
    await expect(getDb().execute(sql`delete from audit_events`)).rejects.toThrow();
  });
});
