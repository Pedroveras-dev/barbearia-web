import "server-only";

import { isSameOriginMutation } from "@/features/auth";
import { getCurrentShop } from "@/features/shops";
import { logoutCustomer } from "@/server/customer-auth/accounts";

import { readCustomerToken, writeCustomerCookie } from "./customer-cookie";

const NO_STORE = { "cache-control": "private, no-store" };

/** POST /cliente/sair: same origin only; ends this device's session and drops the cookie. */
export async function handleCustomerLogout(domainSegment: string): Promise<Response> {
  if (!(await isSameOriginMutation())) return Response.json({ error: { code: "forbidden_origin", message: "Requisição não permitida." } }, { status: 403, headers: NO_STORE });
  const shop = await getCurrentShop(domainSegment);
  if (!shop) return Response.json({ error: { code: "not_found", message: "Página não encontrada." } }, { status: 404, headers: NO_STORE });
  await logoutCustomer(shop.id, await readCustomerToken(), new Date());
  await writeCustomerCookie(null);
  return new Response(null, { status: 303, headers: { location: "/cliente/entrar?saiu=1", ...NO_STORE } });
}
