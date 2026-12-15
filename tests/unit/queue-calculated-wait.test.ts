import { describe, expect, it } from "vitest";

import { withCalculatedWait } from "@/features/queue/server/public-queue";
import { publicWaitEstimate, type WaitItem } from "@/server/agenda/wait-estimate";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const item = (id: string, minutes: number, position: number, startedAt: Date | null = null): WaitItem => ({ id, state: startedAt ? "in_service" : "waiting", durationMinutes: minutes, startedAt, position });

describe("public thermometer with the calculated wait (Jp, 14/12)", () => {
  it("uses the shortest wait among barbers working now", () => {
    const busy = { working: true, items: [item("a", 30, 0), item("b", 20, 1)] };
    const lighter = { working: true, items: [item("c", 30, 0, new Date(NOW.getTime() - 20 * 60_000))] };
    const offDuty = { working: false, items: [] };
    expect(publicWaitEstimate([busy, lighter, offDuty], NOW)).toBe(10);
  });

  it("a free barber working now means no wait; nobody working means no estimate", () => {
    expect(publicWaitEstimate([{ working: true, items: [] }, { working: true, items: [item("a", 30, 0)] }], NOW)).toBe(0);
    expect(publicWaitEstimate([{ working: false, items: [item("a", 30, 0)] }], NOW)).toBeNull();
    expect(publicWaitEstimate([], NOW)).toBeNull();
  });

  it("the calculated wait is a report made now; without it the typed report stays", () => {
    const typed = { waitMinutes: 25, paused: false, updatedAt: new Date(NOW.getTime() - 200 * 60_000) };
    expect(withCalculatedWait(typed, 15, NOW)).toEqual({ waitMinutes: 15, paused: false, updatedAt: NOW });
    expect(withCalculatedWait(null, 0, NOW)).toEqual({ waitMinutes: 0, paused: false, updatedAt: NOW });
    expect(withCalculatedWait(typed, null, NOW)).toBe(typed);
  });

  it("a pause from the panel still wins (its own validity applies)", () => {
    const paused = { waitMinutes: null, paused: true, updatedAt: NOW };
    expect(withCalculatedWait(paused, 15, NOW)).toBe(paused);
  });
});
