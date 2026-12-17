"use server";

import { getRequestShop, isSameOriginMutation, requireActionSession } from "@/features/auth";
import { logger } from "@/lib/logger";
import { whatsappLink, staffBookingMessage } from "@/lib/whatsapp";
import { formatLocalDateLong, formatLocalTime, localDateOf } from "@/server/agenda/time";
import { withStaffLock } from "@/server/auth/staff";
import { createBooking } from "@/server/booking/create";
import { tenantDb } from "@/server/db/tenant";

import { BOOKING_MESSAGES, bookingFormSchema, mayBookFor, type BookingActionResult } from "./contracts";
import { shopUrl } from "./server/share-url";

export type StaffBooked = { when: string; link: string; whatsapp: string | null };
type Result = BookingActionResult<StaffBooked>;
const failure = (code: string): Result => ({ ok: false, error: { code, message: BOOKING_MESSAGES[code] ?? BOOKING_MESSAGES.unavailable! } });

/**
 * The shop books for a customer (phone call, counter, Instagram DM). Owner:
 * any barber; barber: only their own agenda. No deposit (payments later).
 * The answer carries the customer's private link and a WhatsApp link with it,
 * for the staff to send; nothing is sent by the system.
 */
export async function staffBookingAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const shop = await getRequestShop();
  const raw = Object.fromEntries(formData);
  if (!shop || !(await isSameOriginMutation())) return failure("bad_request");
  if (raw.consentimento !== "sim") return failure("staff_consent_required");
  const parsed = bookingFormSchema.safeParse(raw);
  if (!parsed.success) return failure(parsed.error.issues.some((i) => i.path[0] === "horario") ? "slot_taken" : "invalid_input");
  const input = parsed.data;
  if (!mayBookFor(session, input.barbeiro)) return failure("forbidden");
  const allowed = await withStaffLock(session, "queue.operate", async () => true);
  if (!allowed.ok) return failure("forbidden");

  try {
    const now = new Date();
    const result = await createBooking(
      shop.id,
      { barberId: input.barbeiro, serviceId: input.servico, date: input.data, startsAt: input.horario, name: input.nome, phone: input.telefone, consent: true },
      now,
      false,
      { userId: session.userId },
    );
    if (!result.ok) return failure(result.error);
    const { booking, manageToken } = result.data;
    const services = await tenantDb(shop.id).agenda.listServices();
    const service = services.find((s) => s.id === booking.serviceId)?.name ?? "atendimento";
    const when = `${formatLocalDateLong(localDateOf(booking.startsAt))}, às ${formatLocalTime(booking.startsAt)}`;
    const link = (await shopUrl(shop, `/reserva/${manageToken}`)) ?? `/reserva/${manageToken}`;
    const phone = (await tenantDb(shop.id).booking.customerPhone(booking.customerId)) ?? null;
    return { ok: true, data: { when, link, whatsapp: whatsappLink(phone, staffBookingMessage({ shopName: shop.name, when, service, link })) } };
  } catch (error) {
    logger.error({ area: "reserva", acao: "criar_pela_equipe", erro: error instanceof Error ? error.name : "desconhecido" }, "falha ao criar reserva pela equipe");
    return failure("unavailable");
  }
}
