import "server-only";

import type { AuthSession } from "@/server/auth/types";

import { checkRequestSession, getRequestShop, isSameOriginMutation } from "./request";

export type ActionFail = { ok: false; error: { code: string; message: string } };

export const BAD_REQUEST: ActionFail = {
  ok: false,
  error: { code: "bad_request", message: "Não foi possível concluir. Recarregue a página e tente de novo." },
};
export const SIGNED_OUT: ActionFail = { ok: false, error: { code: "unauthenticated", message: "Sua sessão terminou. Entre novamente." } };

/**
 * Every mutation from the panel re-checks, on the server: same origin (CSRF),
 * the shop selected by the Host header and a valid session of that shop. An
 * explicit action counts as activity (`touch`). The role is re-checked later,
 * inside the transaction that writes.
 */
export async function requireActionSession(): Promise<AuthSession | ActionFail> {
  if (!(await isSameOriginMutation())) return BAD_REQUEST;
  const shop = await getRequestShop();
  if (!shop) return BAD_REQUEST;
  const check = await checkRequestSession(shop, { touch: true });
  return check.status === "valid" ? check.session : SIGNED_OUT;
}
