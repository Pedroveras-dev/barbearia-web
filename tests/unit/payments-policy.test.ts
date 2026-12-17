import { describe, expect, it } from "vitest";

import {
  barberIsLate,
  customerCancellation,
  customerReschedule,
  DEFAULT_PAYMENT_POLICY as P,
  delayDiscountCents,
  depositFor,
  isMoreLenient,
  latePayment,
  noShowOutcome,
  parsePaymentPolicy,
  pixLeadMinutes,
  timeline,
} from "@/server/payments/policy";

const T = new Date("2026-12-14T15:00:00Z");
const m = (minutes: number) => new Date(T.getTime() + minutes * 60_000);

describe("payment policy", () => {
  it("validates the configuration: deposit 20–30%, Pix hold at least 30 min", () => {
    expect(parsePaymentPolicy(P)).toEqual(P);
    expect(parsePaymentPolicy({ ...P, depositPercent: 19 })).toBeNull();
    expect(parsePaymentPolicy({ ...P, depositPercent: 31 })).toBeNull();
    expect(parsePaymentPolicy({ ...P, pixHoldMinutes: 10 })).toBeNull();
    expect(parsePaymentPolicy({ ...P, extra: 1 })).toBeNull();
  });

  it("deposit: % of the barber's price rounded up; 30% after a no-show", () => {
    expect(depositFor(3333, P, false)).toBe(667);
    expect(depositFor(3333, P, true)).toBe(1000);
    expect(depositFor(3333, { ...P, depositPercent: 25 }, false)).toBe(834);
  });

  it("Pix lead = hold + minimum lead", () => {
    expect(pixLeadMinutes(P, 60)).toBe(90);
  });

  it("timeline T−55, T−50, T+5, T+10", () => {
    const t = timeline(T, P);
    expect([t.notice, t.fullRefundUntil, t.barberAlert, t.noShowCheck]).toEqual([m(-55), m(-50), m(5), m(10)]);
  });

  it("cancellation: full refund up to T−50 inclusive, then 100% kept", () => {
    expect(customerCancellation(700, T, m(-50), P)).toEqual({ refundCents: 700, retainedCents: 0 });
    expect(customerCancellation(700, T, new Date(m(-50).getTime() + 1), P)).toEqual({ refundCents: 0, retainedCents: 700 });
    expect(customerCancellation(700, T, m(-49), P)).toEqual({ refundCents: 0, retainedCents: 700 });
  });

  it("reschedule: full credit until T−50, 50% kept between T−50 and T, refused from T", () => {
    expect(customerReschedule(667, T, m(-60), P)).toMatchObject({ allowed: true, creditCents: 667, retainedCents: 0 });
    expect(customerReschedule(667, T, m(-30), P)).toMatchObject({ allowed: true, creditCents: 334, retainedCents: 333 });
    expect(customerReschedule(667, T, T, P)).toEqual({ allowed: false, reason: "started" });
  });

  it("T+10 without check-in: automatic only if the notice was delivered and the task is on time", () => {
    const input = { startsAt: T, checkedIn: false, noticeDelivered: true, paid: 700 };
    expect(noShowOutcome({ ...input, now: m(9) }, P)).toEqual({ kind: "not_yet" });
    expect(noShowOutcome({ ...input, now: m(10) }, P)).toEqual({ kind: "automatic", refundCents: 0, retainedCents: 700 });
    expect(noShowOutcome({ ...input, now: m(15) }, P)).toMatchObject({ kind: "automatic" });
    expect(noShowOutcome({ ...input, now: new Date(m(15).getTime() + 1) }, P)).toEqual({ kind: "barber_decides", reason: "task_late" });
    expect(noShowOutcome({ ...input, noticeDelivered: false, now: m(10) }, P)).toEqual({ kind: "barber_decides", reason: "notice_not_delivered" });
    expect(noShowOutcome({ ...input, checkedIn: true, now: m(10) }, P)).toEqual({ kind: "checked_in" });
  });

  it("barber delay: more than 15 min since max(T, arrived_at)", () => {
    expect(barberIsLate(T, m(-5), null, m(15), P)).toBe(false);
    expect(barberIsLate(T, m(-5), null, new Date(m(15).getTime() + 1), P)).toBe(true);
    expect(barberIsLate(T, m(10), null, m(20), P)).toBe(false); // customer arrived late: counts from arrival
    expect(barberIsLate(T, m(10), m(26), m(40), P)).toBe(true);
    expect(barberIsLate(T, null, null, m(60), P)).toBe(false);
    expect(delayDiscountCents(3555, P)).toBe(355);
  });

  it("forgiveness can only be more lenient; late payment confirms or refunds", () => {
    expect(isMoreLenient({ refundCents: 0, retainedCents: 700 }, 300)).toBe(true);
    expect(isMoreLenient({ refundCents: 350, retainedCents: 350 }, 700)).toBe(false);
    expect(isMoreLenient({ refundCents: 0, retainedCents: 700 }, -1)).toBe(false);
    expect(latePayment(true)).toEqual({ kind: "confirm" });
    expect(latePayment(false)).toEqual({ kind: "refund_full" });
  });
});
