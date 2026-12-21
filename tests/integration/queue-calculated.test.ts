import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { loadPublicQueue } from "@/features/queue/server/public-queue";
import { setQueueSettings } from "@/server/platform/queue-settings";
import { registerWalkIn, startItem } from "@/server/booking/staff-ops";
import { tenantDb } from "@/server/db/tenant";
import { getPanelQueue } from "@/features/queue/server/panel-queue";

import { agendaShop, later, NOW } from "./booking-fixtures";

const alwaysOpen = JSON.parse(readFileSync("scripts/queue/sempre-aberta.json", "utf8"));

async function waitShown(shopId: Parameters<typeof loadPublicQueue>[0], now: Date) {
  const queue = await loadPublicQueue(shopId, now);
  return queue.status === "ok" ? queue.view : queue.status;
}

describe("public thermometer from the unified queue (real PostgreSQL)", () => {
  it("shows the calculated wait of the shop and never another shop's queue", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    for (const slug of ["a", "b"]) expect((await setQueueSettings({ slug, data: alwaysOpen, operator: "teste" }, NOW)).ok).toBe(true);

    // Both barbers of A are free: no wait, without anyone typing a report.
    expect(await waitShown(a.id, NOW)).toMatchObject({ state: "empty" });

    // Only B gets walk-ins (both of B's barbers busy): A stays empty.
    const first = await registerWalkIn(b.barber, { durationMinutes: 30 }, NOW);
    const second = await registerWalkIn(b.owner, { durationMinutes: 40 }, NOW);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect((await startItem(b.barber, first.data.id, NOW)).ok).toBe(true);
    expect(await waitShown(a.id, later(1))).toMatchObject({ state: "empty" });
    expect(await waitShown(b.id, later(10))).toMatchObject({ waitMinutes: 20 });
  });

  it("a pause typed in the panel still wins over the calculation", async () => {
    const a = await agendaShop("a");
    expect((await setQueueSettings({ slug: "a", data: alwaysOpen, operator: "teste" }, NOW)).ok).toBe(true);
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: null, paused: true, updatedAt: NOW });
    expect(await waitShown(a.id, later(1))).toMatchObject({ state: "paused" });
  });

  it("the panel shows the same view as the site, without asking to renew a report the site does not use", async () => {
    const a = await agendaShop("a");
    expect((await setQueueSettings({ slug: "a", data: alwaysOpen, operator: "teste" }, NOW)).ok).toBe(true);
    // Typed 65 min ago: alone it would be "cerca de 25 min" with the 60 min reminder due.
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: 25, paused: false, updatedAt: NOW });
    const panel = await getPanelQueue(a.id, later(65));
    expect(panel).toMatchObject({ calculatedNow: true, reminderDue: false, reminderAt: null, saved: { waitMinutes: 25 }, view: { state: "empty", calculated: true } });
    expect(panel.view).toEqual(await waitShown(a.id, later(65)));

    // Paused: the panel follows the pause, and its 60 min reminder is back.
    await tenantDb(a.id).queue.saveStatus({ waitMinutes: null, paused: true, updatedAt: later(65) });
    const paused = await getPanelQueue(a.id, later(130));
    expect(paused).toMatchObject({ calculatedNow: true, reminderDue: true, view: { state: "paused" } });
    expect(paused.view).not.toHaveProperty("calculated");
  });
});
