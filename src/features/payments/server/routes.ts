import "server-only";

import { finishConnection } from "@/server/payments/connection";
import { handleMercadoPagoWebhook } from "@/server/payments/webhook";
import type { HostShop } from "@/server/tenant/resolve";

const NO_STORE = { "cache-control": "no-store" };
const MESSAGES: Record<string, string> = {
  invalid_signature: "Assinatura inválida.",
  not_found: "Não encontrado.",
  not_configured: "Não encontrado.",
  retry: "Falha temporária.",
};

/** POST /api/webhooks/pix on the shop's host: guide 2.3 status codes, `{ error: { code, message } }` on errors. */
export async function pixWebhookResponse(shop: HostShop, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const text = await request.text();
  if (text.length > 32_768) return Response.json({ error: { code: "too_large", message: "Envio grande demais." } }, { status: 413, headers: NO_STORE });
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return Response.json({ error: { code: "invalid_input", message: "Corpo inválido." } }, { status: 400, headers: NO_STORE });
  }
  const result = await handleMercadoPagoWebhook({
    shopId: shop.id,
    signature: request.headers.get("x-signature"),
    requestId: request.headers.get("x-request-id"),
    queryDataId: url.searchParams.get("data.id"),
    body,
    now: new Date(),
  });
  if (result.status === 200) return Response.json({ ok: true }, { headers: NO_STORE });
  return Response.json({ error: { code: result.code, message: MESSAGES[result.code] ?? "Requisição inválida." } }, { status: result.status, headers: NO_STORE });
}

/** GET /api/pagamentos/retorno on the platform host: finishes the OAuth and sends the owner back to the shop's panel. */
export async function oauthCallbackResponse(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const result = await finishConnection({ state, code, now: new Date() });
  if (result.ok) return new Response(null, { status: 303, headers: { location: result.panelUrl, ...NO_STORE } });
  const message =
    result.error === "wrong_mode"
      ? "A conta conectada não corresponde ao modo configurado (teste ou produção). Nada foi salvo."
      : result.error === "provider"
        ? "O Mercado Pago não confirmou a conexão. Nada foi salvo; tente de novo pelo painel."
        : "Link de conexão inválido ou vencido. Volte ao painel da barbearia e tente de novo.";
  return new Response(message, { status: result.error === "provider" ? 502 : 400, headers: { "content-type": "text/plain; charset=utf-8", ...NO_STORE } });
}
