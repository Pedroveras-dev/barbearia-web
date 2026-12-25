import { loadBookingPage, parseBookingSearch } from "@/features/booking";
import { getCurrentShop } from "@/features/shops";

const NO_STORE = { "cache-control": "private, no-store" };
const error = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: NO_STORE });

/**
 * GET /api/horarios?barbeiro&servico&data — free starts of one day, for the
 * booking steps that change on the device (Jp, 17/12/2026, like Navalha & Co.).
 * The shop comes only from the Host header; the slots are computed by the same
 * rules as the page (lead time, opening hours, days off, taken slots). Nothing
 * is written; booking still re-checks the chosen start on the server.
 */
export async function GET(request: Request, context: RouteContext<"/[domain]/api/horarios">) {
  const { domain } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop) return error(404, "not_found", "Barbearia não encontrada.");
  const query = new URL(request.url).searchParams;
  const search = parseBookingSearch({ barbeiro: query.get("barbeiro") ?? undefined, servico: query.get("servico") ?? undefined, data: query.get("data") ?? undefined });
  if (!search.barbeiro || !search.servico || !search.data) return error(400, "invalid_input", "Escolha o serviço, o profissional e o dia.");
  try {
    const page = await loadBookingPage(shop, search, new Date());
    if (page.status !== "choose" || !page.selected) return error(404, "not_available", "Esse serviço não está disponível para reserva.");
    if (page.selected.date !== search.data) return error(404, "not_available", "Esse dia não está aberto para reserva.");
    return Response.json({ date: page.selected.date, slots: page.selected.slots, grid: page.selected.grid }, { headers: NO_STORE });
  } catch {
    return error(503, "unavailable", "Não foi possível buscar os horários agora. Tente de novo.");
  }
}
