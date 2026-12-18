import "server-only";

import { normalizeBrPhone } from "@/lib/br-phone";
import { withStaffLock } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import type { Executor } from "@/server/db/client";
import type { Booking, QueueItem } from "@/server/db/schema-agenda";
import { tenantDb } from "@/server/db/tenant";
import { depositHeld } from "@/server/payments/deposit";
import { requestRefund } from "@/server/payments/refunds";

import { appendBookingAudit, type BookingAuditAction } from "./audit";
import { CONSENT_VERSION } from "./create";
import { canTransition, isBookingState, type BookingState } from "./state-machine";

export type StaffOpError = "forbidden" | "not_found" | "invalid_state" | "invalid_input" | "too_early" | "busy";
export type StaffOpResult<T> = { ok: true; data: T } | { ok: false; error: { code: StaffOpError; message: string } };

const MESSAGES: Record<StaffOpError, string> = {
  forbidden: "Você não tem permissão para esta ação.",
  not_found: "Reserva ou atendimento não encontrado.",
  invalid_state: "A situação mudou em outra tela. Atualize e confira antes de repetir.",
  invalid_input: "Confira os dados informados.",
  too_early: "Ainda dentro da tolerância. \"Cliente ausente\" fica disponível quando ela passar.",
  busy: "Finalize o atendimento em andamento antes de iniciar outro.",
};
class OpFailure extends Error {
  constructor(readonly code: StaffOpError) {
    super(code);
  }
}
const fail = <T>(code: StaffOpError): StaffOpResult<T> => ({ ok: false, error: { code, message: MESSAGES[code] } });

/**
 * Every panel operation: active staff with "queue.operate", re-read in the
 * transaction (withStaffLock). A barber acts only on their own bookings and
 * queue; the owner on the whole shop. Statements run under row level security.
 */
async function operate<T>(actor: AuthSession, work: (tx: Executor) => Promise<T>): Promise<StaffOpResult<T>> {
  try {
    const result = await withStaffLock(actor, "queue.operate", (tx) => work(tx));
    return result.ok ? { ok: true, data: result.data } : fail("forbidden");
  } catch (error) {
    if (error instanceof OpFailure) return fail(error.code);
    throw error;
  }
}

const mayActOn = (actor: AuthSession, barberUserId: string) => actor.role === "owner" || actor.userId === barberUserId;

async function loadBooking(tx: Executor, actor: AuthSession, bookingId: string): Promise<Booking & { state: BookingState }> {
  const booking = await tenantDb(actor.shopId, tx).booking.findById(bookingId);
  if (!booking || !isBookingState(booking.state)) throw new OpFailure("not_found");
  if (!mayActOn(actor, booking.barberUserId)) throw new OpFailure("not_found");
  return booking as Booking & { state: BookingState };
}

async function move(tx: Executor, actor: AuthSession, booking: Booking & { state: BookingState }, to: BookingState, patch: Partial<Booking>, now: Date, action: BookingAuditAction, reason?: string) {
  if (!canTransition(booking.state, to)) throw new OpFailure("invalid_state");
  const store = tenantDb(actor.shopId, tx).booking;
  const row = await store.transition(tx, booking.id, booking.state, booking.revision, { ...patch, state: to }, now);
  if (!row) throw new OpFailure("invalid_state");
  await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action, targetRef: `reserva:${booking.id}`, reason, at: now });
  return row;
}

/** "Cheguei" marked by the barber: the booking joins the barber's unified queue. */
export function markArrived(actor: AuthSession, bookingId: string, now: Date): Promise<StaffOpResult<Booking>> {
  return operate(actor, async (tx) => {
    const booking = await loadBooking(tx, actor, bookingId);
    const row = await move(tx, actor, booking, "arrived", { arrivedAt: now }, now, "booking.arrived");
    const duration = Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000);
    await tenantDb(actor.shopId, tx).queueItems.add(
      { barberUserId: booking.barberUserId, source: "booking", bookingId: booking.id, customerId: booking.customerId, serviceId: booking.serviceId, durationMinutes: duration, createdBy: actor.userId, at: now },
    );
    return row;
  });
}

/** Reverting a check-in needs a reason (guide §7), kept in the audit trail. */
export function revertArrival(actor: AuthSession, bookingId: string, reason: string, now: Date): Promise<StaffOpResult<Booking>> {
  const text = reason.trim();
  if (text.length < 3 || text.length > 200) return Promise.resolve(fail("invalid_input"));
  return operate(actor, async (tx) => {
    const booking = await loadBooking(tx, actor, bookingId);
    const row = await move(tx, actor, booking, "booked", { arrivedAt: null }, now, "booking.arrival_reverted", text);
    const items = await tenantDb(actor.shopId, tx).booking.openQueue(booking.barberUserId);
    const item = items.find((i) => i.item.bookingId === booking.id);
    if (item) await tenantDb(actor.shopId, tx).queueItems.close(item.item.id, "cancelled", now);
    return row;
  });
}

/**
 * "Cliente ausente" (no-show): only after the barber's tolerance, 5 min by
 * default (Jp, 17/12/2026; it replaced the T+10 of the guide). Recorded for
 * future fees; the customer's next deposit is reinforced.
 */
export function markNoShow(actor: AuthSession, bookingId: string, now: Date): Promise<StaffOpResult<Booking>> {
  return operate(actor, async (tx) => {
    const booking = await loadBooking(tx, actor, bookingId);
    const tolerance = await tenantDb(actor.shopId, tx).agenda.toleranceOf(booking.barberUserId);
    if (now.getTime() < booking.startsAt.getTime() + tolerance * 60_000) throw new OpFailure("too_early");
    const row = await move(tx, actor, booking, "no_show", {}, now, "booking.no_show");
    await tenantDb(actor.shopId, tx).booking.markReinforcedDeposit(booking.customerId, true);
    return row;
  });
}

/** The shop cancels: never penalizes the customer (any paid deposit is refunded in full). */
export function cancelByShop(actor: AuthSession, bookingId: string, reason: string, now: Date): Promise<StaffOpResult<Booking>> {
  // The reason is optional since 17/12/2026 (one tap on "Cancelamento"); the audit always has one.
  const text = reason.trim() || "Cancelamento pela barbearia";
  if (text.length < 3 || text.length > 200) return Promise.resolve(fail("invalid_input"));
  return operate(actor, async (tx) => {
    const booking = await loadBooking(tx, actor, bookingId);
    return move(tx, actor, booking, "cancelled", { cancelledAt: now, cancelledBy: "shop" }, now, "booking.cancelled", text);
  });
}

async function loadItem(tx: Executor, actor: AuthSession, itemId: string): Promise<QueueItem> {
  const item = await tenantDb(actor.shopId, tx).queueItems.find(itemId);
  if (!item || !mayActOn(actor, item.barberUserId)) throw new OpFailure("not_found");
  return item;
}

/** "Iniciar": one customer in the chair per barber; a booking becomes "in service". */
export function startItem(actor: AuthSession, itemId: string, now: Date): Promise<StaffOpResult<QueueItem>> {
  return operate(actor, async (tx) => {
    const item = await loadItem(tx, actor, itemId);
    const started = await tenantDb(actor.shopId, tx).queueItems.start(item.id, now);
    if (!started) throw new OpFailure(item.state === "waiting" ? "busy" : "invalid_state");
    if (item.bookingId) {
      const booking = await loadBooking(tx, actor, item.bookingId);
      await move(tx, actor, booking, "in_service", { startedAt: now }, now, "booking.started");
    }
    return started;
  });
}

/** "Finalizar": closes the service; a completed booking clears the reinforced deposit (proposal). */
export function finishItem(actor: AuthSession, itemId: string, now: Date): Promise<StaffOpResult<QueueItem>> {
  return operate(actor, async (tx) => {
    const item = await loadItem(tx, actor, itemId);
    const done = await tenantDb(actor.shopId, tx).queueItems.close(item.id, "done", now);
    if (!done) throw new OpFailure("invalid_state");
    if (item.bookingId) {
      const booking = await loadBooking(tx, actor, item.bookingId);
      await move(tx, actor, booking, "completed", { finishedAt: now }, now, "booking.completed");
      await tenantDb(actor.shopId, tx).booking.markReinforcedDeposit(booking.customerId, false);
    }
    return done;
  });
}

/** "Ajustar espera": the barber corrects the minutes an item is expected to take. */
export function adjustItem(actor: AuthSession, itemId: string, durationMinutes: number, now: Date): Promise<StaffOpResult<QueueItem>> {
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) return Promise.resolve(fail("invalid_input"));
  return operate(actor, async (tx) => {
    const item = await loadItem(tx, actor, itemId);
    const row = await tenantDb(actor.shopId, tx).queueItems.adjustDuration(item.id, durationMinutes);
    if (!row) throw new OpFailure("invalid_state");
    await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "queue_item.adjusted", targetRef: `fila:${item.id}`, reason: `${durationMinutes} min`, at: now });
    return row;
  });
}

export type WalkInInput = { durationMinutes: number; customer?: { name: string; phone: string; consent: boolean } };

/**
 * Walk-in (guide 2.5), always in the queue of who registers it. "Contar
 * atendimento" keeps no name nor phone; "Identificar cliente" needs the
 * customer's consent and stores only name and phone.
 */
export function registerWalkIn(actor: AuthSession, input: WalkInInput, now: Date): Promise<StaffOpResult<QueueItem>> {
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 5 || input.durationMinutes > 480) return Promise.resolve(fail("invalid_input"));
  const c = input.customer;
  const phone = c ? normalizeBrPhone(c.phone) : null;
  const name = c?.name.trim().replace(/\s+/g, " ") ?? "";
  if (c && (!phone || name.length < 2 || name.length > 80)) return Promise.resolve(fail("invalid_input"));
  return operate(actor, async (tx) => {
    const store = tenantDb(actor.shopId, tx).booking;
    const customerId = c && phone ? await store.transaction(async (rls) => (await store.upsertCustomerForBooking(rls, { name, phone, consentVersion: CONSENT_VERSION, at: now })).id) : null;
    await tenantDb(actor.shopId, tx).agenda.ensureBarber(actor.userId, actor.username);
    const item = await tenantDb(actor.shopId, tx).queueItems.add(
      { barberUserId: actor.userId, source: "walk_in", bookingId: null, customerId, serviceId: null, durationMinutes: input.durationMinutes, createdBy: actor.userId, at: now },
    );
    if (!item) throw new OpFailure("forbidden"); // the registering person has no barber profile
    await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: customerId ? "walk_in.identified" : "walk_in.counted", targetRef: `fila:${item.id}`, at: now });
    return item;
  });
}

/**
 * Forgiveness (guide 3.9: the barber may be more lenient, never harsher):
 * after a no-show or a late cancellation, gives the deposit back in full and
 * removes the reinforced deposit of the next booking. Reason and actor are
 * audited; the booking keeps its state (what happened is not rewritten).
 */
export function forgive(actor: AuthSession, bookingId: string, reason: string, now: Date): Promise<StaffOpResult<Booking>> {
  const text = reason.trim();
  if (text.length < 3 || text.length > 200) return Promise.resolve(fail("invalid_input"));
  return operate(actor, async (tx) => {
    const booking = await loadBooking(tx, actor, bookingId);
    if (booking.state !== "no_show" && !(booking.state === "cancelled" && booking.cancelledBy === "customer")) throw new OpFailure("invalid_state");
    const held = await depositHeld(actor.shopId, booking, tx);
    if (held) await requestRefund(actor.shopId, held.payment, held.grossCents, now, tx);
    await tenantDb(actor.shopId, tx).booking.markReinforcedDeposit(booking.customerId, false);
    await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "booking.forgiven", targetRef: `reserva:${booking.id}`, reason: text, at: now });
    return booking;
  });
}

/** "Minha tolerância": each person sets their own, 0 to 60 min (Jp, 17/12/2026). Creates the queue profile if missing. */
export function setOwnTolerance(actor: AuthSession, minutes: number, now: Date): Promise<StaffOpResult<{ minutes: number }>> {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 60) return Promise.resolve(fail("invalid_input"));
  return operate(actor, async (tx) => {
    const agenda = tenantDb(actor.shopId, tx).agenda;
    await agenda.ensureBarber(actor.userId, actor.username);
    if (!(await agenda.setTolerance(actor.userId, minutes))) throw new OpFailure("forbidden");
    await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "agenda.tolerance_updated", targetRef: `tolerancia:${minutes}`, at: now });
    return { minutes };
  });
}
