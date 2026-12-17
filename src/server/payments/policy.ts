import { z } from "zod";

import { percentCeil, percentFloor, type Cents } from "@/lib/money";

/**
 * Deposit and no-show policy (pure; guide Fase 3 and §7). Every value comes
 * from the shop's validated configuration and is copied into each booking as
 * `policy_snapshot`: an old booking is never recalculated with a newer policy.
 *
 * Defaults are the guide's values, except `pixHoldMinutes` = 30, adopted by
 * the team plan of 12/12/2026 because the Mercado Pago Pix APIs document a
 * 30-minute minimum (A20). "Multa" never appears: only the deposit is kept.
 */
export const paymentPolicySchema = z
  .object({
    version: z.literal(1),
    depositPercent: z.number().int().min(20).max(30),
    reinforcedDepositPercent: z.number().int().min(20).max(30),
    lateCancelRetentionPercent: z.number().int().min(0).max(100),
    noShowRetentionPercent: z.number().int().min(0).max(100),
    lateRescheduleRetentionPercent: z.number().int().min(0).max(100),
    pixHoldMinutes: z.number().int().min(30).max(60),
    noticeBeforeMinutes: z.literal(55),
    fullRefundUntilMinutes: z.literal(50),
    barberAlertAfterMinutes: z.literal(5),
    noShowAfterMinutes: z.literal(10),
    taskToleranceMinutes: z.number().int().min(0).max(5),
    barberDelayMinutes: z.literal(15),
    barberDelayDiscountPercent: z.number().int().min(0).max(100),
  })
  .strict();

export type PaymentPolicy = z.infer<typeof paymentPolicySchema>;

export const DEFAULT_PAYMENT_POLICY: PaymentPolicy = {
  version: 1,
  depositPercent: 20,
  reinforcedDepositPercent: 30,
  lateCancelRetentionPercent: 100,
  noShowRetentionPercent: 100,
  lateRescheduleRetentionPercent: 50,
  pixHoldMinutes: 30,
  noticeBeforeMinutes: 55,
  fullRefundUntilMinutes: 50,
  barberAlertAfterMinutes: 5,
  noShowAfterMinutes: 10,
  taskToleranceMinutes: 5,
  barberDelayMinutes: 15,
  barberDelayDiscountPercent: 10,
};

export function parsePaymentPolicy(raw: unknown): PaymentPolicy | null {
  const parsed = paymentPolicySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const MINUTE = 60_000;
const at = (startsAt: Date, minutes: number) => new Date(startsAt.getTime() + minutes * MINUTE);

/** Deposit: % of the barber's price, rounded up to the cent; reinforced after a no-show. */
export function depositFor(priceCents: Cents, policy: PaymentPolicy, reinforced: boolean): Cents {
  return percentCeil(priceCents, reinforced ? policy.reinforcedDepositPercent : policy.depositPercent);
}

/** Pix requires `now + hold + lead ≤ T` (guide 3.2 with the adopted 30 min hold). */
export const pixLeadMinutes = (policy: PaymentPolicy, minLeadMinutes: number) => policy.pixHoldMinutes + minLeadMinutes;

/** Instants of the timeline of one booking (tasks are scheduled at these). */
export function timeline(startsAt: Date, policy: PaymentPolicy) {
  return {
    notice: at(startsAt, -policy.noticeBeforeMinutes),
    fullRefundUntil: at(startsAt, -policy.fullRefundUntilMinutes),
    barberAlert: at(startsAt, policy.barberAlertAfterMinutes),
    noShowCheck: at(startsAt, policy.noShowAfterMinutes),
  };
}

/**
 * "Até T−50" is inclusive (confirmed by Jp, 14/12): at exactly T−50:00.000
 * the refund is still full; one millisecond later it is late. Amounts kept are rounded DOWN: rounding favors the customer.
 */
export const isBeforeRefundCutoff = (now: Date, startsAt: Date, policy: PaymentPolicy) => now.getTime() <= timeline(startsAt, policy).fullRefundUntil.getTime();

export type MoneySplit = { refundCents: Cents; retainedCents: Cents };
const split = (paid: Cents, retainPercent: number): MoneySplit => {
  const retainedCents = percentFloor(paid, retainPercent);
  return { refundCents: paid - retainedCents, retainedCents };
};

/** Customer cancels: full refund until T−50, then `lateCancelRetentionPercent` is kept. */
export function customerCancellation(paid: Cents, startsAt: Date, now: Date, policy: PaymentPolicy): MoneySplit {
  return isBeforeRefundCutoff(now, startsAt, policy) ? split(paid, 0) : split(paid, policy.lateCancelRetentionPercent);
}

/** The shop cancels (or the platform fails): always a full refund (guide: "falha nossa nunca pune o cliente"). */
export const shopCancellation = (paid: Cents): MoneySplit => split(paid, 0);

export type RescheduleOutcome = { allowed: false; reason: "started" } | ({ allowed: true; creditCents: Cents } & MoneySplit);

/** Reschedule: full credit until T−50; between T−50 and T the configured share is kept; at or after T, not allowed. */
export function customerReschedule(paid: Cents, startsAt: Date, now: Date, policy: PaymentPolicy): RescheduleOutcome {
  if (now.getTime() >= startsAt.getTime()) return { allowed: false, reason: "started" };
  const kept = isBeforeRefundCutoff(now, startsAt, policy) ? split(paid, 0) : split(paid, policy.lateRescheduleRetentionPercent);
  return { allowed: true, creditCents: kept.refundCents, ...kept, refundCents: 0 };
}

/**
 * T+10 without check-in. The automatic outcome applies only when the platform
 * did its part: the T−55 notice was delivered and the task ran within the
 * tolerance after T+10. Otherwise the barber decides (never automatic
 * retention: guide 3.8).
 */
export type NoShowInput = {
  startsAt: Date;
  now: Date;
  checkedIn: boolean;
  noticeDelivered: boolean;
  paid: Cents;
};
export type NoShowOutcome =
  | { kind: "not_yet" }
  | { kind: "checked_in" }
  | ({ kind: "automatic" } & MoneySplit)
  | { kind: "barber_decides"; reason: "notice_not_delivered" | "task_late" };

export function noShowOutcome(input: NoShowInput, policy: PaymentPolicy): NoShowOutcome {
  const due = timeline(input.startsAt, policy).noShowCheck.getTime();
  if (input.now.getTime() < due) return { kind: "not_yet" };
  if (input.checkedIn) return { kind: "checked_in" };
  if (!input.noticeDelivered) return { kind: "barber_decides", reason: "notice_not_delivered" };
  if (input.now.getTime() > due + policy.taskToleranceMinutes * MINUTE) return { kind: "barber_decides", reason: "task_late" };
  return { kind: "automatic", ...split(input.paid, policy.noShowRetentionPercent) };
}

/**
 * Barber delay: more than 15 min since max(T, arrived_at) without starting.
 * The customer chooses ONE compensation: full refund, or reschedule with the
 * discount. Base of the discount (Jp, 14/12): the price of the cut already
 * booked and paid for, not the new one.
 */
export function barberIsLate(startsAt: Date, arrivedAt: Date | null, startedAt: Date | null, now: Date, policy: PaymentPolicy): boolean {
  if (!arrivedAt) return false;
  const base = Math.max(startsAt.getTime(), arrivedAt.getTime());
  const reference = startedAt ? startedAt.getTime() : now.getTime();
  return reference - base > policy.barberDelayMinutes * MINUTE;
}

export const delayDiscountCents = (bookedPriceCents: Cents, policy: PaymentPolicy): Cents => percentFloor(bookedPriceCents, policy.barberDelayDiscountPercent);

/**
 * Price of the new booking of a reschedule (Jp, 14/12): the normal price of
 * the new date, minus the barber-delay discount when there is one; never negative.
 */
export const rescheduledPriceCents = (normalPriceCents: Cents, discountCents: Cents): Cents => Math.max(0, normalPriceCents - discountCents);

/**
 * Forgiveness: the barber may only be more lenient. A proposed retention is
 * accepted only if it keeps no more than the current one.
 */
export function isMoreLenient(current: MoneySplit, proposedRetainedCents: Cents): boolean {
  return Number.isSafeInteger(proposedRetainedCents) && proposedRetainedCents >= 0 && proposedRetainedCents <= current.retainedCents;
}

/** Late payment (after the hold): confirm only if the slot is still free; otherwise a full refund. */
export const latePayment = (slotStillFree: boolean) => (slotStillFree ? ({ kind: "confirm" } as const) : ({ kind: "refund_full" } as const));
