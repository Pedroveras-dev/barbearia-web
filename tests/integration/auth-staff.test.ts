import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { setPasswordWithToken } from "@/server/auth/password-tokens";
import {
  changeUserRole,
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
      await changeUserRole(barber.session, barber.session.userId, "owner", T0),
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

describe("the shop never loses its last active owner", () => {
  it("blocks deactivating or demoting the only owner, including self", async () => {
    const a = await shopWithOwner("a");
    const owner = await signIn(a.id, "dono", a.ownerPassword);
    expect((await deactivateUser(owner.session, owner.session.userId, T0)).error?.code).toBe("last_owner");
    expect((await changeUserRole(owner.session, owner.session.userId, "barber", T0)).error?.code).toBe("last_owner");
  });

  it("holds under concurrency: two owners deactivating each other leaves exactly one", async () => {
    for (let round = 0; round < 5; round++) {
      await getDb().execute(sql`TRUNCATE TABLE shops RESTART IDENTITY CASCADE`);
      const a = await shopWithOwner("a");
      const { owner: first, barber: second, barberId } = await barberOf(a, "socio");
      await changeUserRole(first.session, barberId, "owner", T0);
      const secondOwner = { ...second.session, role: "owner" as const };

      const results = await Promise.all([
        deactivateUser(first.session, secondOwner.userId, T0),
        deactivateUser(secondOwner, first.session.userId, T0),
        changeUserRole(first.session, secondOwner.userId, "barber", T0),
      ]);
      const active = await getDb().execute(sql`select count(*)::int as n from users where shop_id = ${a.id} and role = 'owner' and active`);
      expect(active.rows[0]).toEqual({ n: 1 });
      expect(results.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    }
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
