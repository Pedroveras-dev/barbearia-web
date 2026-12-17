"use server";

import { requireActionSession } from "@/features/auth";
import type { ActionResult } from "@/features/auth/contracts";
import { parseDayIntervals } from "@/server/agenda/setup";
import { saveOpeningHours, saveShopProfile } from "@/server/branding/owner-edit";
import { WEEKDAYS, type WeeklyHours } from "@/server/queue/opening-hours";

type Result = ActionResult<{ redirectTo: string }>;
const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};
const done = (aviso: string): Result => ({ ok: true, data: { redirectTo: `/painel/barbearia?aviso=${aviso}` } });

/** Owner: public text and contacts. The shop is the session's; browser ids are never read. */
export async function saveShopProfileAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const result = await saveShopProfile(
    session,
    {
      tagline: text(form, "frase"),
      about: text(form, "sobre"),
      neighborhood: text(form, "bairro"),
      address: text(form, "endereco"),
      whatsapp: text(form, "whatsapp"),
      phone: text(form, "telefone"),
    },
    new Date(),
  );
  return result.ok ? done("dados") : result;
}

/** Owner: opening hours shown on the home page and used by the queue thermometer. */
export async function saveOpeningHoursAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const hours = {} as WeeklyHours;
  for (const day of WEEKDAYS) {
    const parsed = parseDayIntervals(text(form, `horas_${day}`));
    if (!parsed) return { ok: false, error: { code: "invalid_input", message: "Horário inválido: use 09:00-12:00, 13:00-18:00 (vazio = fechado)." } };
    hours[day] = parsed;
  }
  const limit = text(form, "limite").trim();
  const result = await saveOpeningHours(session, { hours, fullThresholdMinutes: /^\d{1,4}$/.test(limit) ? Number(limit) : Number.NaN }, new Date());
  return result.ok ? done("horario") : result;
}
