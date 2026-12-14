import { getCurrentShop } from "@/features/shops";
import { serviceWorkerSource } from "@/server/pwa/manifest";

/** GET /sw.js — service worker of the shop host (scope "/"); it never stores private responses. */
export async function GET(_request: Request, context: RouteContext<"/[domain]/sw.js">) {
  const { domain } = await context.params;
  if (!(await getCurrentShop(domain))) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(serviceWorkerSource(), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": "/" },
  });
}
