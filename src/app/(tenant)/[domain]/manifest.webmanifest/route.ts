import { getShopBranding } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { shopManifest } from "@/server/pwa/manifest";

/** GET /manifest.webmanifest — the installable app of the shop selected by the Host header. */
export async function GET(_request: Request, context: RouteContext<"/[domain]/manifest.webmanifest">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const { theme } = await getShopBranding(shop);
  return new Response(JSON.stringify(shopManifest(shop, theme)), {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "private, max-age=300" },
  });
}
