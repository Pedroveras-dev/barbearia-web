import { checkRequestSession } from "@/features/auth";
import { getPanelQueueFor } from "@/features/queue";
import { getCurrentShop } from "@/features/shops";

const NO_STORE = { "cache-control": "private, no-store" };
const error = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: NO_STORE });

/**
 * GET /api/painel/fila — private panel data (saved report, revision, reminder)
 * for the owner/barber of the shop selected by the Host header. Outside the
 * proxy's /painel gate on purpose: the panel polls it, and polling must not
 * record activity or keep a session alive (touch: false). Read-only.
 */
export async function GET(_request: Request, context: RouteContext<"/[domain]/api/painel/fila">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return error(404, "not_found", "Barbearia não encontrada.");
  const check = await checkRequestSession(shop, { touch: false });
  if (check.status === "foreign") return error(403, "forbidden", "Acesso negado.");
  if (check.status !== "valid") return error(401, "unauthenticated", "Sua sessão terminou. Entre novamente.");
  const panel = await getPanelQueueFor(check.session, new Date());
  if (!panel) return error(403, "forbidden", "Acesso negado.");
  return Response.json(panel, { headers: NO_STORE });
}
