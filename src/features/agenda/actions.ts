"use server";

import type { ActionResult } from "@/features/auth/contracts";
import { requireActionSession } from "@/features/auth";
import { parseBrlInput } from "@/lib/money";
import { addDaysOff, parseDayIntervals, removeDaysOff, saveAgendaSettings, saveBarber, saveOffer, saveService, type SetupResult } from "@/server/agenda/setup";
import { adjustItem, cancelByShop, finishItem, forgive, markArrived, markNoShow, registerWalkIn, revertArrival, startItem } from "@/server/booking/staff-ops";
import { processRefunds, refundBookingDeposit } from "@/server/payments/refunds";

import { settingsHref, type SettingsSection } from "./settings-sections";

type Result = ActionResult<{ redirectTo: string }>;
const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
};
const int = (form: FormData, key: string) => (/^\d{1,6}$/.test(text(form, key)) ? Number(text(form, key)) : Number.NaN);
/** Back to the same settings section, with the notice of what was saved. */
const done = (section: SettingsSection, aviso: string): Result => ({ ok: true, data: { redirectTo: `${settingsHref(section)}&aviso=${aviso}` } });
/** The queue and today's bookings live on the panel's first screen (Jp, 17/12). */
const doneOnPanel = (aviso: string): Result => ({ ok: true, data: { redirectTo: `/painel?aviso=${aviso}` } });
const invalid = (message: string): Result => ({ ok: false, error: { code: "invalid_input", message } });
const fromSetup = (result: SetupResult, section: SettingsSection, aviso: string): Result => (result.ok ? done(section, aviso) : { ok: false, error: result.error });

const WEEK = [
  ["sun", "dom"],
  ["mon", "seg"],
  ["tue", "ter"],
  ["wed", "qua"],
  ["thu", "qui"],
  ["fri", "sex"],
  ["sat", "sab"],
] as const;

export async function saveSettingsAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const deposit = text(form, "sinal");
  return fromSetup(
    await saveAgendaSettings(session, {
      minLeadMinutes: int(form, "antecedencia"),
      slotStepMinutes: int(form, "intervalo"),
      horizonDays: int(form, "horizonte"),
      maxActivePerPhone: int(form, "limite"),
      depositPercent: deposit === "" ? null : int(form, "sinal"),
    }),
    "regras",
    "configuracao",
  );
}

export async function saveBarberAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const hours: Record<string, [string, string][]> = {};
  for (const [key, field] of WEEK) {
    const parsed = parseDayIntervals(text(form, `horas_${field}`));
    if (!parsed) return invalid(`Horário de ${field} inválido: use 09:00-12:00, 13:00-18:00.`);
    hours[key] = parsed;
  }
  return fromSetup(
    await saveBarber(session, { userId: text(form, "usuario"), displayName: text(form, "nome"), bookable: text(form, "reservavel") === "sim", hours, position: int(form, "posicao") || 0 }),
    "profissionais",
    "profissional",
  );
}

export async function saveServiceAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const id = text(form, "id");
  return fromSetup(
    await saveService(session, { id: id || undefined, name: text(form, "nome"), bufferMinutes: int(form, "margem") || 0, active: text(form, "ativo") !== "nao", position: int(form, "posicao") || 0 }),
    "servicos",
    "servico",
  );
}

export async function saveOfferAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const price = parseBrlInput(text(form, "preco"));
  if (price === null) return invalid("Preço inválido: use, por exemplo, 35,00.");
  return fromSetup(
    await saveOffer(session, { barberUserId: text(form, "barbeiro"), serviceId: text(form, "servico"), priceCents: price, durationMinutes: int(form, "duracao"), active: text(form, "ativo") !== "nao" }),
    "precos",
    "preco",
  );
}

export async function addDaysOffAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const from = text(form, "de");
  return fromSetup(await addDaysOff(session, { barberUserId: text(form, "barbeiro"), from, to: text(form, "ate") || from }, new Date()), "folgas", "folga");
}

export async function removeDaysOffAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  return fromSetup(await removeDaysOff(session, text(form, "id")), "folgas", "folga-removida");
}

/** Queue and booking operations of the day (owner or barber; a barber acts only on their own items). */
export async function operateAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const now = new Date();
  const id = text(form, "id");
  const reason = text(form, "motivo");
  switch (text(form, "acao")) {
    case "chegou":
      return toResult(await markArrived(session, id, now), "chegou");
    case "desfazer":
      return toResult(await revertArrival(session, id, reason, now));
    case "falta":
      return toResult(await markNoShow(session, id, now), "ausente");
    case "cancelar": {
      const result = await cancelByShop(session, id, reason, now);
      if (result.ok) {
        // Cancelled by the shop: the deposit always goes back in full (guide 3.5).
        await refundBookingDeposit(session.shopId, id, "full", now);
        await processRefunds(session.shopId, now).catch(() => undefined);
      }
      return toResult(result, "cancelado");
    }
    case "perdoar": {
      const result = await forgive(session, id, reason, now);
      if (result.ok) await processRefunds(session.shopId, now).catch(() => undefined);
      return toResult(result);
    }
    case "iniciar":
      return toResult(await startItem(session, id, now), "iniciado");
    case "finalizar":
      return toResult(await finishItem(session, id, now), "encerrado");
    case "ajustar":
      return toResult(await adjustItem(session, id, int(form, "minutos"), now));
    default:
      return invalid("Ação desconhecida.");
  }
}

/** "Contar atendimento" (anonymous) or "Identificar cliente" (name + phone with consent). */
export async function walkInAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const identify = text(form, "tipo") === "identificar";
  const customer = identify ? { name: text(form, "nome"), phone: text(form, "telefone"), consent: true } : undefined;
  return toResult(await registerWalkIn(session, { durationMinutes: int(form, "minutos"), customer }, new Date()), identify ? "cliente" : "atendimento");
}

function toResult(result: { ok: true } | { ok: false; error: { code: string; message: string } }, aviso = "feito"): Result {
  return result.ok ? doneOnPanel(aviso) : { ok: false, error: result.error };
}
