import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { loadPublicQueue } from "@/features/queue/server/public-queue";
import { setQueueSettings } from "@/server/platform/queue-settings";
import { registerWalkIn, startItem } from "@/server/booking/staff-ops";
import { tenantDb } from "@/server/db/tenant";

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
});
