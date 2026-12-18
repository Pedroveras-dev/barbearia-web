import { z } from "zod";

/** Server Action result (guide 2.3). */
export type BookingActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } } | null;

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * /reservar?barbeiro=<id>&servico=<id>&data=YYYY-MM-DD — the URL is the
 * selection (shareable, back/forward work). Malformed values are dropped,
 * never used in a query; repeated parameters use the first.
 */
export type BookingSearch = { barbeiro: string | null; servico: string | null; data: string | null };

export function parseBookingSearch(raw: Record<string, string | string[] | undefined>): BookingSearch {
  const first = (key: string) => {
    const value = raw[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const pick = (key: string, schema: z.ZodType<string>) => {
    const parsed = schema.safeParse(first(key));
    return parsed.success ? parsed.data : null;
  };
  return { barbeiro: pick("barbeiro", uuid), servico: pick("servico", uuid), data: pick("data", localDate) };
}

export function bookingHref(search: Partial<BookingSearch>, base = "/reservar"): string {
  const params = new URLSearchParams();
  if (search.barbeiro) params.set("barbeiro", search.barbeiro);
  if (search.servico) params.set("servico", search.servico);
  if (search.data) params.set("data", search.data);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** Booking form (field names in pt-BR, as posted by the page). Authority (shop, price, duration) never comes from here. */
export const bookingFormSchema = z.object({
  barbeiro: uuid,
  servico: uuid,
  data: localDate,
  horario: z.string().datetime({ offset: true }),
  nome: z.string().trim().min(2).max(80),
  // Required on the public page (checked in server/booking/create.ts); optional when the staff books.
  telefone: z.string().trim().max(20).optional().default(""),
  observacao: z.string().trim().max(300).optional().default(""),
});

/** Public booking with a customer account (Jp, 17/12/2026): name and phone come from the account, never from the form. */
export const customerBookingFormSchema = bookingFormSchema.omit({ nome: true, telefone: true });

export const accountCancelSchema = z.object({ reserva: uuid });

export const manageFormSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export const BOOKING_MESSAGES: Record<string, string> = {
  invalid_input: "Confira o nome e o telefone com DDD.",
  slot_taken: "Esse horário acabou de ser ocupado ou não está mais disponível. Escolha outro.",
  limit_reached: "Este telefone já tem o número máximo de reservas ativas nesta barbearia. Para marcar outra, cancele uma delas pelo link da reserva.",
  not_available: "A reserva on-line não está disponível para esse serviço agora.",
  bad_request: "Não foi possível concluir. Recarregue a página e tente de novo.",
  unavailable: "Não foi possível reservar agora. Nada foi salvo; tente de novo.",
  forbidden: "Você só pode marcar horários na sua própria agenda.",
};

/** Notice texts (versions in server/booking/create.ts). Change both together. */
/** Staff booking: the owner books for any barber; a barber only on their own agenda. */
export const mayBookFor = (session: { role: string; userId: string }, barberId: string) => session.role === "owner" || barberId === session.userId;

/** Staff booking notice (version "aviso-reserva-equipe-v1" in server/booking/create.ts). No checkbox (Jp, 17/12/2026). */
export const STAFF_CONSENT_TEXT =
  "Nome e telefone servem só para esta reserva e para avisos sobre ela. São apagados 12 meses depois do último atendimento, ou antes se o cliente pedir.";

/** Public booking notice (version "aviso-reserva-v1"). No checkbox (Jp, 17/12/2026). */
export const CONSENT_TEXT =
  "Seu nome e telefone servem só para esta reserva e para avisos sobre ela. São apagados 12 meses depois do último atendimento, ou antes se você pedir.";

/** Reschedule from the private page: the token, the new start and whether it is the barber-delay compensation. */
export const rescheduleFormSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  data: localDate,
  horario: z.string().datetime({ offset: true }),
  atraso: z.enum(["sim", "nao"]),
});

export const RESCHEDULE_MESSAGES: Record<string, string> = {
  not_found: "Reserva não encontrada.",
  not_allowed: "Esta reserva não pode mais ser remarcada por aqui. Fale com a barbearia.",
  invalid_input: "Escolha um dos horários da lista.",
  not_available: "A reserva on-line deste serviço foi desligada pela barbearia. Fale com ela.",
  slot_taken: "Esse horário acabou de ser ocupado. Escolha outro; nada mudou na sua reserva.",
  conflict: "A reserva mudou enquanto você escolhia. Recarregue a página e confira.",
  bad_request: "Não foi possível concluir. Recarregue a página e tente de novo.",
};
