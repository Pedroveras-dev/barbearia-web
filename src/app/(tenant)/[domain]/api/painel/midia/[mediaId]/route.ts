import { getCurrentShop } from "@/features/shops";
import { mediaNotFound, servePrivateObject } from "@/server/media/local-serving";

/**
 * GET /api/painel/midia/<mediaId>?exp=…&sig=… — private master of a photo,
 * LOCAL storage driver only (404 otherwise). Authorized by the signature
 * alone, like an R2 presigned URL; the signed shop is the Host's shop. Outside
 * the proxy's /painel gate on purpose (an <img> loads it), like api/painel/fila.
 */
export async function GET(request: Request, context: RouteContext<"/[domain]/api/painel/midia/[mediaId]">) {
  const { domain, mediaId } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return mediaNotFound();
  const query = new URL(request.url).searchParams;
  return servePrivateObject({ shopId: shop.id, mediaId, exp: query.get("exp"), sig: query.get("sig"), now: new Date() });
}
