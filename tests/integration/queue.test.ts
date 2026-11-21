import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { loadPublicQueue } from "@/features/queue/server/public-queue";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { setQueueSettings } from "@/server/platform/queue-settings";

import { minutes, shopWithOwner, T0 } from "./auth-fixtures";

const preset = (name: string) => JSON.parse(readFileSync(`scripts/queue/${name}.json`, "utf8"));

async function configured(slug: string) {
  const shop = await shopWithOwner(slug);
  expect((await setQueueSettings({ slug, data: preset("sempre-aberta"), operator: "teste" }, T0)).ok).toBe(true);
  return shop;
}

describe("queue thermometer data (real PostgreSQL)", () => {
  it("A and B each read only their own report; writing A does not change B", async () => {
    const a = await configured("a");
    const b = await configured("b");
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 25, paused: false, updatedAt: T0 });
    await tenantDb(b.id).queue.saveStatus({ waitMinutes: 90, paused: false, updatedAt: T0 });
    const beforeB = await tenantDb(b.id).queue.getStatus();

    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 0, paused: false, updatedAt: minutes(5) });

    expect(await tenantDb(a.id).queue.getStatus()).toMatchObject({ waitMinutes: 0 });
    expect(await tenantDb(b.id).queue.getStatus()).toEqual(beforeB);
    expect((await loadPublicQueue(a.id, minutes(10))).status === "ok" && (await loadPublicQueue(b.id, minutes(10)))).toMatchObject({
      view: { state: "full", waitMinutes: 90 },
    });
  });

  it("reading (page, API, polling) never changes the instant of the shop's report", async () => {
    const a = await configured("a");
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 25, paused: false, updatedAt: T0 });
    const before = await getDb().execute(sql`select updated_at, xmin::text as version from queue_status`);

    for (const at of [minutes(1), minutes(30), minutes(119), minutes(200)]) await loadPublicQueue(a.id, at);

    const after = await getDb().execute(sql`select updated_at, xmin::text as version from queue_status`);
    expect(after.rows).toEqual(before.rows); // same value and same row version: nothing was written
  });

  it("an informed wait is shown as informed, never reduced with time", async () => {
    const a = await configured("a");
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 40, paused: false, updatedAt: T0 });
    for (const at of [minutes(1), minutes(60), minutes(120)]) {
      expect(await loadPublicQueue(a.id, at)).toMatchObject({ status: "ok", view: { state: "normal", waitMinutes: 40 } });
    }
    expect(await loadPublicQueue(a.id, new Date(minutes(120).getTime() + 1))).toMatchObject({ status: "ok", view: { state: "stale" } });
  });

  it("without settings the thermometer is hidden (not Sem fila, not zero)", async () => {
    const a = await shopWithOwner("a");
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 0, paused: false, updatedAt: T0 });
    expect(await loadPublicQueue(a.id, minutes(1))).toEqual({ status: "unconfigured" });
  });

  it("corrupted stored settings also hide the thermometer", async () => {
    const a = await configured("a");
    await getDb().execute(sql`update queue_settings set config = '{"version":1,"fullThresholdMinutes":-5}'::jsonb where shop_id = ${a.id}`);
    expect(await loadPublicQueue(a.id, minutes(1))).toEqual({ status: "unconfigured" });
  });

  it("a database failure is 'unavailable', never Sem fila or zero minutes", async () => {
    const a = await configured("a");
    const failing = {
      getSettings: () => Promise.reject(new Error("connection refused")),
      getStatus: () => Promise.reject(new Error("connection refused")),
    };
    expect(await loadPublicQueue(a.id, minutes(1), failing)).toEqual({ status: "unavailable" });
  });

  it("the database refuses out-of-range values and a missing wait without pause", async () => {
    const a = await configured("a");
    await expect(tenantDb(a.id).queue.saveStatus({ waitMinutes: 721, paused: false, updatedAt: T0 })).rejects.toThrow();
    await expect(tenantDb(a.id).queue.saveStatus({ waitMinutes: -1, paused: false, updatedAt: T0 })).rejects.toThrow();
    await expect(tenantDb(a.id).queue.saveStatus({ waitMinutes: null, paused: false, updatedAt: T0 })).rejects.toThrow();
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 30, paused: true, updatedAt: T0 });
    expect(await tenantDb(a.id).queue.getStatus()).toMatchObject({ paused: true, waitMinutes: null });
  });
});

describe("queue settings command (real PostgreSQL)", () => {
  it("invalid input is rejected and nothing is written", async () => {
    await shopWithOwner("a");
    const bad = { ...preset("comercial"), fullThresholdMinutes: 0 };
    const result = await setQueueSettings({ slug: "a", data: bad, operator: "teste" }, T0);
    expect(result.ok).toBe(false);
    expect((await getDb().execute(sql`select 1 from queue_settings`)).rows).toHaveLength(0);
  });

  it("valid input changes only the target shop and is audited", async () => {
    const a = await configured("a");
    const b = await configured("b");
    const beforeB = await tenantDb(b.id).queue.getSettings();
    expect((await setQueueSettings({ slug: "a", data: preset("comercial"), operator: "teste" }, T0)).ok).toBe(true);

    expect(await tenantDb(a.id).queue.getSettings()).toMatchObject({ hours: { sun: [] } });
    expect(await tenantDb(b.id).queue.getSettings()).toEqual(beforeB);
    const audit = await getDb().execute(sql`select count(*)::int as n from audit_events where shop_id = ${a.id} and action = 'shop.queue_settings_updated'`);
    expect(audit.rows[0]).toEqual({ n: 2 });
  });

  it("requires an operator and an existing shop", async () => {
    expect((await setQueueSettings({ slug: "nao-existe", data: preset("comercial"), operator: "teste" }, T0)).ok).toBe(false);
    await shopWithOwner("a");
    expect((await setQueueSettings({ slug: "a", data: preset("comercial"), operator: " " }, T0)).ok).toBe(false);
  });
});
