import "server-only";

import { withStaffLock } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import { appendBookingAudit, type BookingAuditAction } from "@/server/booking/audit";
import type { Executor } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { DEFAULT_PAYMENT_POLICY, parsePaymentPolicy } from "@/server/payments/policy";

import { agendaConfigSchema, parseBarberHours } from "./policy";
import { localDateOf, zonedInstant } from "./time";

export type SetupResult = { ok: true } | { ok: false; error: { code: "forbidden" | "invalid_input" | "not_found"; message: string } };
const INVALID = (message = "Confira os valores informados.") => ({ ok: false as const, error: { code: "invalid_input" as const, message } });

class SetupFailure extends Error {}

/** Owner only (capability "shop.manage_public"), re-checked in the transaction; each change is audited. */
async function asOwner(actor: AuthSession, action: BookingAuditAction, work: (tx: Executor) => Promise<string | void>): Promise<SetupResult> {
  try {
    const result = await withStaffLock(actor, "shop.manage_public", async (tx) => {
      const ref = await work(tx);
      await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action, targetRef: ref || undefined, at: new Date() });
    });
    return result.ok ? { ok: true } : { ok: false, error: { code: "forbidden", message: "Somente o dono altera a agenda da barbearia." } };
  } catch (error) {
    if (error instanceof SetupFailure) return { ok: false, error: { code: "not_found", message: "Item não encontrado nesta barbearia." } };
    throw error;
  }
}

/**
 * Turns the agenda on with the shop's own values. The deposit percentage is
 * the shop's choice within the guide's 20–30%; every other policy value is
 * the guide's (DEFAULT_PAYMENT_POLICY) and is copied into each booking.
 */
export function saveAgendaSettings(actor: AuthSession, input: { minLeadMinutes: number; slotStepMinutes: number; horizonDays: number; maxActivePerPhone: number; depositPercent: number | null }): Promise<SetupResult> {
  const config = agendaConfigSchema.safeParse({ version: 1, minLeadMinutes: input.minLeadMinutes, slotStepMinutes: input.slotStepMinutes, horizonDays: input.horizonDays, maxActivePerPhone: input.maxActivePerPhone });
  if (!config.success) return Promise.resolve(INVALID());
  const policy = input.depositPercent === null ? null : parsePaymentPolicy({ ...DEFAULT_PAYMENT_POLICY, depositPercent: input.depositPercent });
  if (input.depositPercent !== null && !policy) return Promise.resolve(INVALID("O sinal precisa ficar entre 20% e 30%."));
  if (config.data.minLeadMinutes < 60) return Promise.resolve(INVALID("A antecedência mínima é de 60 minutos."));
  return asOwner(actor, "agenda.settings_updated", async (tx) => {
    await tenantDb(actor.shopId, tx).agenda.saveSettings(config.data, policy);
  });
}

/** "seg 09:00-12:00, 13:00-18:00" per weekday → validated weekly hours. */
export function saveBarber(actor: AuthSession, input: { userId: string; displayName: string; bookable: boolean; hours: unknown; position: number }): Promise<SetupResult> {
  const name = input.displayName.trim();
  const hours = parseBarberHours(input.hours);
  if (name.length < 1 || name.length > 60 || !hours.ok || !Number.isInteger(input.position) || input.position < 0 || input.position > 999) {
    return Promise.resolve(INVALID(hours.ok ? undefined : "Horários inválidos: use HH:MM-HH:MM, sem sobrepor intervalos."));
  }
  return asOwner(actor, "agenda.barber_saved", async (tx) => {
    if (!(await tenantDb(actor.shopId, tx).agenda.saveBarber({ userId: input.userId, displayName: name, bookable: input.bookable, hours: hours.hours, position: input.position }))) throw new SetupFailure();
    return `usuario:${input.userId}`;
  });
}

export function saveService(actor: AuthSession, input: { id?: string; name: string; bufferMinutes: number; active: boolean; position: number }): Promise<SetupResult> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80 || !Number.isInteger(input.bufferMinutes) || input.bufferMinutes < 0 || input.bufferMinutes > 120) return Promise.resolve(INVALID());
  return asOwner(actor, "agenda.service_saved", async (tx) => {
    const id = await tenantDb(actor.shopId, tx).agenda.saveService({ ...input, name });
    if (!id) throw new SetupFailure();
    return `servico:${id}`;
  });
}

export function saveOffer(actor: AuthSession, input: { barberUserId: string; serviceId: string; priceCents: number; durationMinutes: number; active: boolean }): Promise<SetupResult> {
  if (!Number.isSafeInteger(input.priceCents) || input.priceCents < 0 || input.priceCents > 10_000_000 || !Number.isInteger(input.durationMinutes) || input.durationMinutes < 5 || input.durationMinutes > 480) {
    return Promise.resolve(INVALID());
  }
  return asOwner(actor, "agenda.offer_saved", async (tx) => {
    if (!(await tenantDb(actor.shopId, tx).agenda.saveOffer(input))) throw new SetupFailure();
    return `servico:${input.serviceId}`;
  });
}

/** Whole local days off, from `from` to `to` inclusive (guide 2.1: that day is not offered). */
export function addDaysOff(actor: AuthSession, input: { barberUserId: string; from: string; to: string }, now: Date): Promise<SetupResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from) || !/^\d{4}-\d{2}-\d{2}$/.test(input.to) || input.to < input.from || input.from < localDateOf(now)) return Promise.resolve(INVALID("Informe um período a partir de hoje."));
  const startsAt = zonedInstant(input.from, 0);
  const endsAt = zonedInstant(input.to, 24 * 60);
  if (endsAt.getTime() - startsAt.getTime() > 366 * 24 * 3600_000) return Promise.resolve(INVALID("Período longo demais."));
  return asOwner(actor, "agenda.time_off_added", async (tx) => {
    const id = await tenantDb(actor.shopId, tx).agenda.addTimeOff({ barberUserId: input.barberUserId, startsAt, endsAt, createdBy: actor.userId, at: now });
    if (!id) throw new SetupFailure();
    return `folga:${id}`;
  });
}

export function removeDaysOff(actor: AuthSession, id: string): Promise<SetupResult> {
  return asOwner(actor, "agenda.time_off_removed", async (tx) => {
    if (!(await tenantDb(actor.shopId, tx).agenda.removeTimeOff(id))) throw new SetupFailure();
    return `folga:${id}`;
  });
}

/** "09:00-12:00, 13:00-18:00" → [["09:00","12:00"],["13:00","18:00"]]; null if malformed. */
export function parseDayIntervals(text: string): [string, string][] | null {
  const trimmed = text.trim();
  if (trimmed === "") return [];
  const parts = trimmed.split(",").map((p) => p.trim());
  const out: [string, string][] = [];
  for (const part of parts) {
    const m = /^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/.exec(part);
    if (!m) return null;
    out.push([m[1]!, m[2]!]);
  }
  return out;
}
