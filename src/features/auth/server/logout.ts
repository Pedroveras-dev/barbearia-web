import "server-only";

import { getCurrentShop } from "@/features/shops";
import { revokeSessionByToken } from "@/server/auth/sessions";

import { clearSessionCookie, isSameOriginMutation, readSessionToken } from "./request";

const NO_STORE = { "cache-control": "no-store" };

/**
 * POST /sair. A Route Handler (not a Server Action) so the protected page is
 * not re-rendered after the cookie is cleared and the 303 works with or
 * without JavaScript. The session row is revoked, so a copied cookie dies too.
 */
export async function handleLogout(domainSegment: string): Promise<Response> {
  if (!(await isSameOriginMutation())) {
    return Response.json({ error: { code: "forbidden_origin", message: "Requisição não permitida." } }, { status: 403, headers: NO_STORE });
  }
  const shop = await getCurrentShop(domainSegment);
  if (!shop) return Response.json({ error: { code: "not_found", message: "Página não encontrada." } }, { status: 404, headers: NO_STORE });

  await revokeSessionByToken(await readSessionToken(), shop.id, new Date(), "logout");
  await clearSessionCookie();
  return new Response(null, { status: 303, headers: { location: "/entrar?motivo=saiu", ...NO_STORE } });
}
