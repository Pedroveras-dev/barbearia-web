import { oauthFinishResponse } from "@/features/payments";
import { getCurrentShop } from "@/features/shops";

/** GET /painel/agenda/pix — end of the Mercado Pago connection, behind the owner's session on the shop host. */
export async function GET(request: Request, context: RouteContext<"/[domain]/painel/agenda/pix">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return oauthFinishResponse(shop, request);
}
