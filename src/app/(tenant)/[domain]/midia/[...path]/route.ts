import { getCurrentShop } from "@/features/shops";
import { mediaNotFound, servePublicObject } from "@/server/media/local-serving";

/**
 * GET /midia/<key> — public photo copies and logos of the shop selected by the
 * Host header, LOCAL storage driver only (404 otherwise; R2 serves its own
 * public URL). Only keys under this shop's prefix are served.
 */
export async function GET(_request: Request, context: RouteContext<"/[domain]/midia/[...path]">) {
  const { domain, path } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return mediaNotFound();
  return servePublicObject({ shopId: shop.id, segments: path });
}
