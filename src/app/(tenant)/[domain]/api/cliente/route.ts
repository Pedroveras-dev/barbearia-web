import { z } from "zod";

import { loadClientArea, MAX_TOKENS } from "@/features/booking/server/client-area";
import { getCustomer } from "@/features/customer-account";
import { getCurrentShop } from "@/features/shops";

const NO_STORE = { "cache-control": "private, no-store" };
const body = z.object({ reservas: z.array(z.string().max(64)).max(MAX_TOKENS) });

/**
 * POST /api/cliente — today's queue (times and state, no names) and the
 * bookings of the signed-in account and those whose private links this device keeps. The links go in the body,
 * never in the URL, so they stay out of access logs. The shop comes from the
 * Host only; a link of another shop is simply not found.
 */
export async function POST(request: Request, context: RouteContext<"/[domain]/api/cliente">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return Response.json({ error: { code: "not_found", message: "Barbearia não encontrada." } }, { status: 404, headers: NO_STORE });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: { code: "invalid_input", message: "Pedido inválido." } }, { status: 400, headers: NO_STORE });
  const now = new Date();
  const area = await loadClientArea(shop, parsed.data.reservas, await getCustomer(shop, now), now);
  return Response.json(area, { headers: NO_STORE });
}
