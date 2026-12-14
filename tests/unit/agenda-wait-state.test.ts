import { describe, expect, it } from "vitest";

import { remainingMinutes, shortestWait, waitForItem, waitForNewArrival, type WaitItem } from "@/server/agenda/wait-estimate";
import { canCustomerCheckIn, canTransition, isFinal } from "@/server/booking/state-machine";

const now = new Date("2026-12-14T13:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

describe("calculated wait (guide 2.4)", () => {
  it("10 min left on the current service + items of 30 and 20 ahead = 60 min", () => {
    const items: WaitItem[] = [
      { id: "cur", state: "in_service", durationMinutes: 40, startedAt: minutesAgo(30), position: 0 },
      { id: "x", state: "waiting", durationMinutes: 30, startedAt: null, position: 1 },
      { id: "y", state: "waiting", durationMinutes: 20, startedAt: null, position: 2 },
    ];
    expect(waitForNewArrival(items, now)).toBe(60);
    expect(waitForItem(items, "y", now)).toBe(40);
    expect(waitForItem(items, "x", now)).toBe(10);
    expect(waitForItem(items, "cur", now)).toBeNull();
    expect(waitForItem(items, "missing", now)).toBeNull();
  });

  it("an overrun service counts 0, never negative; partial minutes round up", () => {
    expect(remainingMinutes({ durationMinutes: 30, startedAt: minutesAgo(45) }, now)).toBe(0);
    expect(remainingMinutes({ durationMinutes: 30, startedAt: new Date(now.getTime() - 29.5 * 60_000) }, now)).toBe(1);
  });

  it("the public estimate is the shortest wait among working barbers", () => {
    const busy: WaitItem[] = [{ id: "a", state: "waiting", durationMinutes: 30, startedAt: null, position: 1 }];
    expect(shortestWait([busy, []], now)).toBe(0);
    expect(shortestWait([busy], now)).toBe(30);
    expect(shortestWait([], now)).toBeNull();
  });
});

describe("booking state machine", () => {
  it("allows only the defined transitions", () => {
    expect(canTransition("pending_payment", "booked")).toBe(true);
    expect(canTransition("pending_payment", "expired")).toBe(true);
    expect(canTransition("booked", "arrived")).toBe(true);
    expect(canTransition("arrived", "booked")).toBe(true); // barber reverts a check-in (with a reason)
    expect(canTransition("in_service", "completed")).toBe(true);
    expect(canTransition("completed", "cancelled")).toBe(false);
    expect(canTransition("expired", "booked")).toBe(true); // late payment, slot still free
    expect(canTransition("expired", "arrived")).toBe(false);
    expect(canTransition("booked", "completed")).toBe(false);
    expect(isFinal("no_show")).toBe(true);
  });

  it("customer check-in opens at T−15", () => {
    const startsAt = new Date(now.getTime() + 15 * 60_000);
    expect(canCustomerCheckIn("booked", startsAt, now)).toBe(true);
    expect(canCustomerCheckIn("booked", startsAt, new Date(now.getTime() - 1))).toBe(false);
    expect(canCustomerCheckIn("pending_payment", startsAt, now)).toBe(false);
  });
});
