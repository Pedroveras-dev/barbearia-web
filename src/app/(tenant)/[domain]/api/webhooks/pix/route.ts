import { pixWebhookResponse } from "@/features/payments";
import { getCurrentShop } from "@/features/shops";

/**
 * POST /api/webhooks/pix — Mercado Pago notifications of THIS shop's charges
 * (notification_url points at the shop's own host). The body is never
 * trusted: the payment is re-read from the provider (server/payments/webhook.ts).
 */
export async function POST(request: Request, context: RouteContext<"/[domain]/api/webhooks/pix">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return Response.json({ error: { code: "not_found", message: "Não encontrado." } }, { status: 404, headers: { "cache-control": "no-store" } });
  return pixWebhookResponse(shop, request);
}
