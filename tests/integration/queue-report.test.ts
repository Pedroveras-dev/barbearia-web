import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { loadPublicQueue } from "@/features/queue/server/public-queue";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { createBarber, deactivateUser } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { setQueueSettings } from "@/server/platform/queue-settings";
import { loadPanelQueue, reportQueue } from "@/server/queue/report";

import { minutes, shopWithOwner, signIn, T0, testPassword, type TestShop } from "./auth-fixtures";

const alwaysOpen = JSON.parse(readFileSync("scripts/queue/sempre-aberta.json", "utf8"));

async function configuredShop(slug: string): Promise<TestShop & { ownerSession: AuthSession }> {
  const shop = await shopWithOwner(slug);
  expect((await setQueueSettings({ slug, data: alwaysOpen, operator: "teste" }, T0)).ok).toBe(true);
  const { session } = await signIn(shop.id, shop.owner, shop.ownerPassword);
  return { ...shop, ownerSession: session };
}

async function barberOf(shop: TestShop & { ownerSession: AuthSession }): Promise<AuthSession> {
  const created = await createBarber(shop.ownerSession, "barbeiro", T0);
  if (!created.ok) throw new Error(created.error.code);
  const password = testPassword();
  await setPasswordWithToken({ shopId: shop.id, shopSlug: shop.slug, token: created.data.token, newPassword: password, now: T0 });
  return (await signIn(shop.id, "barbeiro", password)).session;
}

const auditCount = async (shopId: string) =>
  ((await getDb().execute(sql`select count(*)::int as n from audit_events where shop_id = ${shopId} and action = 'queue.updated'`)).rows[0] as { n: number }).n;

describe("reportQueue — authorized queue updates (real PostgreSQL)", () => {
  it("the owner and a barber update their own shop; the public view follows", async () => {
    const c = await configuredShop("c");
    const barber = await barberOf(c);

    const first = await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, minutes(1));
    expect(first).toMatchObject({ ok: true, data: { saved: { waitMinutes: 25, paused: false, revision: 1 }, view: { state: "normal" } } });
    const second = await reportQueue(barber, { kind: "wait", waitMinutes: 60 }, 1, minutes(2));
    expect(second).toMatchObject({ ok: true, data: { saved: { waitMinutes: 60, revision: 2 }, view: { state: "full" } } });

    expect(await loadPublicQueue(c.id, minutes(3))).toMatchObject({ status: "ok", view: { state: "full", waitMinutes: 60 } });
  });

  it("the instant comes from the server clock passed in, and the shop from the session", async () => {
    const a = await configuredShop("a");
    const b = await configuredShop("b");
    await reportQueue(a.ownerSession, { kind: "wait", waitMinutes: 10 }, 0, minutes(7));
    expect(await tenantDb(a.id).queue.getStatus()).toMatchObject({ updatedAt: minutes(7) });
    expect(await tenantDb(b.id).queue.getStatus()).toBeNull(); // B untouched
  });

  it("pause hides the wait; resuming requires a wait again", async () => {
    const c = await configuredShop("c");
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, minutes(1));
    expect(await reportQueue(c.ownerSession, { kind: "pause" }, 1, minutes(2))).toMatchObject({ ok: true, data: { view: { state: "paused" } } });
    expect(await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 0 }, 2, minutes(3))).toMatchObject({ ok: true, data: { view: { state: "empty" } } });
  });

  it("a stale form (old revision) never overwrites a newer update", async () => {
    const c = await configuredShop("c");
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, minutes(1));
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 40 }, 1, minutes(2)); // another tab
    const stale = await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 5 }, 1, minutes(3));
    expect(stale).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await tenantDb(c.id).queue.getStatus()).toMatchObject({ waitMinutes: 40, revision: 2 });
    expect(await auditCount(c.id)).toBe(2);
  });

  it("two concurrent submissions with the same revision: exactly one is saved and audited", async () => {
    const c = await configuredShop("c");
    const results = await Promise.all([
      reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 15 }, 0, minutes(1)),
      reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 30 }, 0, minutes(1)),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error.code === "conflict")).toHaveLength(1);
    expect(await auditCount(c.id)).toBe(1);
    expect(await tenantDb(c.id).queue.getStatus()).toMatchObject({ revision: 1 });
  });

  it("a deactivated barber's existing session cannot write (role re-checked in the transaction)", async () => {
    const c = await configuredShop("c");
    const barber = await barberOf(c);
    await deactivateUser(c.ownerSession, barber.userId, T0);
    expect(await reportQueue(barber, { kind: "wait", waitMinutes: 10 }, 0, minutes(1))).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await tenantDb(c.id).queue.getStatus()).toBeNull();
    expect(await auditCount(c.id)).toBe(0);
  });

  it.each([
    ["negative", { kind: "wait", waitMinutes: -1 }],
    ["fractional", { kind: "wait", waitMinutes: 2.5 }],
    ["above 720", { kind: "wait", waitMinutes: 721 }],
  ] as const)("invalid wait (%s) writes nothing", async (_label, input) => {
    const c = await configuredShop("c");
    expect(await reportQueue(c.ownerSession, input, 0, minutes(1))).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await tenantDb(c.id).queue.getStatus()).toBeNull();
    expect(await auditCount(c.id)).toBe(0);
  });

  it("without queue settings nothing is saved and the panel explains why", async () => {
    const shop = await shopWithOwner("d");
    const { session } = await signIn(shop.id, shop.owner, shop.ownerPassword);
    expect(await reportQueue(session, { kind: "wait", waitMinutes: 10 }, 0, minutes(1))).toMatchObject({ ok: false, error: { code: "not_configured" } });
    expect(await loadPanelQueue(shop.id, minutes(1))).toMatchObject({ configured: false, saved: null });
  });

  it("the audit entry records shop, actor, time and change, consistent with the write", async () => {
    const c = await configuredShop("c");
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, minutes(4));
    const rows = (await getDb().execute(sql`select actor_type, actor_user_id, reason, created_at from audit_events where shop_id = ${c.id} and action = 'queue.updated'`)).rows;
    const normalized = rows.map((row) => ({ ...row, created_at: new Date(String(row.created_at)) }));
    expect(normalized).toEqual([{ actor_type: "user", actor_user_id: c.ownerSession.userId, reason: "espera 25 min", created_at: minutes(4) }]);
  });
});

describe("loadPanelQueue — reminder eligibility from the T07 rule (real PostgreSQL)", () => {
  it.each([
    [59, false, "normal"],
    [60, true, "normal"],
    [120, true, "normal"],
    [121, false, "stale"],
  ])("report %i min old → reminder %s, public state %s", async (age, reminderDue, state) => {
    const c = await configuredShop("c");
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, T0);
    expect(await loadPanelQueue(c.id, minutes(age))).toMatchObject({ reminderDue, view: { state } });
  });

  it("reading the panel never renews the report", async () => {
    const c = await configuredShop("c");
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, T0);
    for (const age of [10, 61, 130]) await loadPanelQueue(c.id, minutes(age));
    expect(await tenantDb(c.id).queue.getStatus()).toMatchObject({ updatedAt: T0, revision: 1 });
  });

  it("a confirmation renews the information and clears the reminder", async () => {
    const c = await configuredShop("c");
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 0, T0);
    expect(await loadPanelQueue(c.id, minutes(65))).toMatchObject({ reminderDue: true });
    await reportQueue(c.ownerSession, { kind: "wait", waitMinutes: 25 }, 1, minutes(65)); // same value, explicitly confirmed
    expect(await loadPanelQueue(c.id, minutes(66))).toMatchObject({ reminderDue: false, view: { state: "normal" } });
  });
});
