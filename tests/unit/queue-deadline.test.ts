import { describe, expect, it } from "vitest";

import { estimatedServerNow, hasPassed } from "@/features/queue/deadline";

// The page anchors time to the server's clock at receipt and measures elapsed
// time with two clocks: the monotonic one (may stop while the device sleeps)
// and the wall clock (may be wrong, but its difference still shows elapsed time).
const anchor = { serverNowMs: Date.parse("2026-11-23T13:00:00Z"), perfAtReceipt: 1_000, dateAtReceipt: Date.parse("2020-01-01T00:00:00Z") };
const MIN = 60_000;

describe("estimatedServerNow", () => {
  it("uses elapsed time, not the device's absolute clock (device set to 2020)", () => {
    expect(estimatedServerNow(anchor, 1_000 + 5 * MIN, anchor.dateAtReceipt + 5 * MIN)).toBe(anchor.serverNowMs + 5 * MIN);
  });

  it("after sleep the monotonic clock may lag; the larger elapsed time wins", () => {
    expect(estimatedServerNow(anchor, 1_000 + MIN, anchor.dateAtReceipt + 90 * MIN)).toBe(anchor.serverNowMs + 90 * MIN);
  });

  it("a wall clock moved backwards does not rewind time", () => {
    expect(estimatedServerNow(anchor, 1_000 + 10 * MIN, anchor.dateAtReceipt - 60 * MIN)).toBe(anchor.serverNowMs + 10 * MIN);
  });
});

describe("hasPassed", () => {
  const changesAtMs = anchor.serverNowMs + 30 * MIN;
  it("false before the instant, true at and after it", () => {
    expect(hasPassed(changesAtMs, anchor, 1_000 + 30 * MIN - 1, anchor.dateAtReceipt)).toBe(false);
    expect(hasPassed(changesAtMs, anchor, 1_000 + 30 * MIN, anchor.dateAtReceipt)).toBe(true);
  });

  it("null means nothing changes with time", () => {
    expect(hasPassed(null, anchor, 1e12, anchor.dateAtReceipt + 1e12)).toBe(false);
  });
});
