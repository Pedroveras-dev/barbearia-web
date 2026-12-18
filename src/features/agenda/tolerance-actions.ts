"use server";

import type { ActionResult } from "@/features/auth/contracts";
import { requireActionSession } from "@/features/auth";
import { setOwnTolerance } from "@/server/booking/staff-ops";

type Result = ActionResult<{ redirectTo: string }>;

/** "Minha tolerância": each person sets only their own (the session's user); nothing else comes from the form. */
export async function saveToleranceAction(_state: Result, form: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = form.get("minutos");
  const minutes = typeof raw === "string" && /^\d{1,2}$/.test(raw) ? Number(raw) : Number.NaN;
  const result = await setOwnTolerance(session, minutes, new Date());
  return result.ok ? { ok: true, data: { redirectTo: "/painel/agenda/tolerancia?aviso=tolerancia" } } : { ok: false, error: result.error };
}
