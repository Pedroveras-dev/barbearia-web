"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { login, loginWithCode } from "@/server/auth/login";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { createBarber, deactivateUser, issueBarberReset, revokeStaffSessions } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";

import {
  createBarberFormSchema,
  loginCodeFormSchema,
  loginFormSchema,
  setPasswordFormSchema,
  targetUserFormSchema,
  type ActionResult,
} from "./contracts";
import { BAD_REQUEST, requireActionSession, type ActionFail } from "./server/action-session";
import { getRequestShop, isSameOriginMutation, readChallengeCookie, readSessionToken, writeChallengeCookie, writeSessionCookie } from "./server/request";

const fail = (code: string, message: string): ActionFail => ({ ok: false, error: { code, message } });

type Navigate = ActionResult<{ redirectTo: string }>;

/**
 * Ends an auth transition. Without JavaScript (native form POST) a 303 is sent.
 * With JavaScript, Next.js renders an action's redirect target in the same
 * request without passing through the proxy rewrite, which lands on the 404
 * page (seen in the browser on Next 16.4.6); the client then does a full
 * navigation through the proxy instead (also discarding any cached UI).
 */
async function navigate(target: "/painel" | "/entrar?motivo=senha-definida" | "/entrar/codigo" | "/entrar?motivo=codigo-expirado"): Promise<Navigate> {
  if ((await headers()).has("next-action")) return { ok: true, data: { redirectTo: target } };
  redirect(target);
}

export async function loginAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return BAD_REQUEST;
  const shop = await getRequestShop();
  const input = loginFormSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !input.success) return BAD_REQUEST;

  const result = await login({
    shopId: shop.id,
    username: input.data.usuario,
    password: input.data.senha,
    now: new Date(),
    previousToken: await readSessionToken(),
  });
  if (!result.ok) return result;
  if ("challenge" in result.data) {
    await writeChallengeCookie(result.data.challenge);
    return navigate("/entrar/codigo");
  }
  await writeSessionCookie(result.data.token);
  return navigate("/painel");
}

/** Second step of the login (owner with two-step verification on). */
export async function loginCodeAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return BAD_REQUEST;
  const shop = await getRequestShop();
  const input = loginCodeFormSchema.safeParse(Object.fromEntries(formData));
  const challenge = await readChallengeCookie();
  if (!shop || !input.success) return BAD_REQUEST;
  if (!challenge) return navigate("/entrar?motivo=codigo-expirado");
  const result = await loginWithCode({ shopId: shop.id, challenge, code: input.data.codigo, now: new Date(), previousToken: await readSessionToken() });
  if (!result.ok && result.error.code === "invalid_code") return result;
  await writeChallengeCookie(null);
  if (!result.ok) return navigate("/entrar?motivo=codigo-expirado");
  await writeSessionCookie(result.data.token);
  return navigate("/painel");
}

export async function setPasswordAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return BAD_REQUEST;
  const shop = await getRequestShop();
  const input = setPasswordFormSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !input.success) return BAD_REQUEST;
  if (input.data.senha !== input.data.confirmacao) return fail("mismatch", "As duas senhas não são iguais.");

  const result = await setPasswordWithToken({
    shopId: shop.id,
    shopSlug: shop.slug,
    token: input.data.codigo,
    newPassword: input.data.senha,
    now: new Date(),
  });
  if (!result.ok) return result;
  return navigate("/entrar?motivo=senha-definida");
}

/** Every staff action re-checks origin, host shop and session; the role is re-checked in the transaction. */
async function actionSession(): Promise<AuthSession | ActionFail> {
  return requireActionSession();
}

type IssuedCode = { username: string; code: string; expiresAt: string };

function formatExpiry(date: Date): string {
  return date.toLocaleTimeString("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" });
}

export async function createBarberAction(_prev: ActionResult<IssuedCode>, formData: FormData): Promise<ActionResult<IssuedCode>> {
  const session = await actionSession();
  if ("ok" in session) return session;
  const input = createBarberFormSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return BAD_REQUEST;
  const result = await createBarber(session, input.data.usuario, new Date());
  if (!result.ok) return result;
  refresh();
  return { ok: true, data: { username: result.data.username, code: result.data.token, expiresAt: formatExpiry(result.data.expiresAt) } };
}

async function targetFrom(formData: FormData): Promise<string | null> {
  const input = targetUserFormSchema.safeParse(Object.fromEntries(formData));
  return input.success ? input.data.usuarioId : null;
}

export async function barberResetAction(_prev: ActionResult<IssuedCode>, formData: FormData): Promise<ActionResult<IssuedCode>> {
  const session = await actionSession();
  if ("ok" in session) return session;
  const target = await targetFrom(formData);
  if (!target) return BAD_REQUEST;
  const result = await issueBarberReset(session, target, new Date());
  if (!result.ok) return result;
  return { ok: true, data: { username: result.data.username, code: result.data.token, expiresAt: formatExpiry(result.data.expiresAt) } };
}

export async function deactivateAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await actionSession();
  if ("ok" in session) return session;
  const target = await targetFrom(formData);
  if (!target) return BAD_REQUEST;
  const result = await deactivateUser(session, target, new Date());
  if (!result.ok) return result;
  refresh();
  return { ok: true, data: undefined };
}

export async function revokeSessionsAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await actionSession();
  if ("ok" in session) return session;
  const target = await targetFrom(formData);
  if (!target) return BAD_REQUEST;
  const result = await revokeStaffSessions(session, target, new Date());
  if (!result.ok) return result;
  return { ok: true, data: undefined };
}
