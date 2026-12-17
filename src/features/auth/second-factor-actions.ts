"use server";

import { confirmEnrollment, disableSecondFactor, startEnrollment } from "@/server/auth/second-factor";

import { loginCodeFormSchema, type ActionResult } from "./contracts";
import { BAD_REQUEST, requireActionSession } from "./server/action-session";

export type EnrollmentStep = { step: "scan"; secret: string; uri: string } | { step: "codes"; recoveryCodes: string[] } | { step: "off" };
type StepResult = ActionResult<EnrollmentStep>;

/**
 * Owner's two-step verification in the panel. Every action re-checks origin,
 * host shop and session (requireActionSession); the owner role is re-read in
 * the transaction. The secret and the recovery codes go only to this page.
 */
export async function startSecondFactorAction(): Promise<StepResult> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const result = await startEnrollment(session, new Date());
  return result.ok ? { ok: true, data: { step: "scan", ...result.data } } : result;
}

export async function confirmSecondFactorAction(_prev: StepResult, formData: FormData): Promise<StepResult> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const input = loginCodeFormSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return BAD_REQUEST;
  const result = await confirmEnrollment(session, input.data.codigo, new Date());
  return result.ok ? { ok: true, data: { step: "codes", recoveryCodes: result.data.recoveryCodes } } : result;
}

export async function disableSecondFactorAction(_prev: StepResult, formData: FormData): Promise<StepResult> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const input = loginCodeFormSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return BAD_REQUEST;
  const result = await disableSecondFactor(session, input.data.codigo, new Date());
  return result.ok ? { ok: true, data: { step: "off" } } : result;
}
