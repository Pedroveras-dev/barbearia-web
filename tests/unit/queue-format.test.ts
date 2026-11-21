import { describe, expect, it } from "vitest";

import { describeUpdate, toPublicView } from "@/features/queue/format";
import type { QueueView } from "@/server/queue/display-state";

const local = (iso: string) => new Date(`${iso}-03:00`);

describe("describeUpdate — time of the shop's report, in America/Fortaleza", () => {
  it("same day: clock time and minutes ago", () => {
    expect(describeUpdate(local("2026-11-23T14:05:00").toISOString(), local("2026-11-23T14:17:30").getTime())).toBe("às 14:05 (há 12 min)");
  });

  it("less than a minute: agora há pouco", () => {
    expect(describeUpdate(local("2026-11-23T14:05:00").toISOString(), local("2026-11-23T14:05:40").getTime())).toBe("às 14:05 (agora há pouco)");
  });

  it("another day: date and time, no minutes count", () => {
    expect(describeUpdate(local("2026-11-22T18:40:00").toISOString(), local("2026-11-23T09:10:00").getTime())).toBe("em 22/11 às 18:40");
  });

  it("does not depend on UTC: 01:30 UTC on the 24th is 22:30 on the 23rd in Fortaleza", () => {
    expect(describeUpdate("2026-11-24T01:30:00.000Z", local("2026-11-23T22:45:00").getTime())).toBe("às 22:30 (há 15 min)");
  });
});

describe("toPublicView — only public fields leave the server", () => {
  it("normal: state, wait, report time and changesAt", () => {
    const view: QueueView = {
      state: "normal",
      waitMinutes: 25,
      updatedAt: local("2026-11-23T14:05:00"),
      validUntil: local("2026-11-23T16:05:00"),
      changesAt: local("2026-11-23T16:05:00"),
    };
    expect(toPublicView(view)).toEqual({
      state: "normal",
      waitMinutes: 25,
      updatedAt: local("2026-11-23T14:05:00").toISOString(),
      changesAt: local("2026-11-23T16:05:00").toISOString(),
    });
  });

  it("closed: no minutes and no report time", () => {
    expect(toPublicView({ state: "closed", changesAt: null })).toEqual({ state: "closed", changesAt: null });
  });

  it("stale keeps the reason and, when known, the time of the old report", () => {
    expect(toPublicView({ state: "stale", reason: "expired", updatedAt: local("2026-11-23T07:00:00"), changesAt: null })).toEqual({
      state: "stale",
      reason: "expired",
      updatedAt: local("2026-11-23T07:00:00").toISOString(),
      changesAt: null,
    });
  });
});
