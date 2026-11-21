import { loadPublicQueue } from "@/features/queue";
import { getCurrentShop } from "@/features/shops";

const NO_STORE = { "cache-control": "private, no-store" };

/**
 * GET /api/fila — public thermometer of the shop selected by the Host header.
 * The shop never comes from the query string or the body; any `shopId` sent by
 * the browser is ignored. Read-only; nothing is cached or written.
 */
export async function GET(_request: Request, context: RouteContext<"/[domain]/api/fila">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) {
    return Response.json({ error: { code: "not_found", message: "Barbearia não encontrada." } }, { status: 404, headers: NO_STORE });
  }
  const queue = await loadPublicQueue(shop.id, new Date());
  if (queue.status === "unavailable") {
    return Response.json(
      { error: { code: "queue_unavailable", message: "Não foi possível consultar a fila agora." } },
      { status: 503, headers: NO_STORE },
    );
  }
  return Response.json(queue, { headers: NO_STORE });
}
