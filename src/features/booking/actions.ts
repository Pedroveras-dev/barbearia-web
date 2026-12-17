"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getRequestShop, isSameOriginMutation } from "@/features/auth";
import { logger } from "@/lib/logger";
import { createBooking } from "@/server/booking/create";
import { cancelByCustomer } from "@/server/booking/customer";
import { isPixReady, paidDepositCents } from "@/server/payments/connection";
import { processRefunds, refundBookingDeposit } from "@/server/payments/refunds";

import { BOOKING_MESSAGES, bookingFormSchema, manageFormSchema, type BookingActionResult } from "./contracts";

type Navigate = BookingActionResult<{ redirectTo: string }>;
const failure = (code: string): Navigate => ({ ok: false, error: { code, message: BOOKING_MESSAGES[code] ?? BOOKING_MESSAGES.unavailable! } });

/** Same navigation rule as the login (D-T20): with JavaScript the client follows `redirectTo` through the proxy. */
async function navigate(target: string): Promise<Navigate> {
  if ((await headers()).has("next-action")) return { ok: true, data: { redirectTo: target } };
  redirect(target);
}

/**
 * Public booking. The shop is the one of the Host header; everything else is
 * re-derived and re-checked on the server (server/booking/create.ts). The
 * private link carries the token; it is never logged.
 */
export async function createBookingAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return failure("bad_request");
  const shop = await getRequestShop();
  if (!shop) return failure("bad_request");
  const raw = Object.fromEntries(formData);
  if (raw.consentimento !== "sim") return failure("consent_required");
  const parsed = bookingFormSchema.safeParse(raw);
  if (!parsed.success) return failure(parsed.error.issues.some((i) => i.path[0] === "horario") ? "slot_taken" : "invalid_input");
  const input = parsed.data;
  let token: string;
  try {
    const result = await createBooking(
      shop.id,
      { barberId: input.barbeiro, serviceId: input.servico, date: input.data, startsAt: input.horario, name: input.nome, phone: input.telefone, consent: true },
      new Date(),
      await isPixReady(shop.id),
    );
    if (!result.ok) return failure(result.error);
    token = result.data.manageToken;
  } catch (error) {
    logger.error({ area: "reserva", acao: "criar", erro: error instanceof Error ? error.name : "desconhecido" }, "falha ao criar reserva");
    return failure("unavailable");
  }
  return navigate(`/reserva/${token}`);
}

export async function cancelBookingAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return failure("bad_request");
  const shop = await getRequestShop();
  const parsed = manageFormSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !parsed.success) return failure("bad_request");
  const token = parsed.data.token;
  const result = await cancelByCustomer(shop.id, token, new Date(), await paidDepositCents(shop.id, token));
  if (!result.ok) {
    return { ok: false, error: { code: result.error, message: result.error === "not_found" ? "Reserva não encontrada." : "Esta reserva não pode mais ser cancelada por aqui. Fale com a barbearia." } };
  }
  const refund = result.data.money?.refundCents ?? 0;
  if (refund > 0) {
    const now = new Date();
    await refundBookingDeposit(shop.id, result.data.booking.id, refund, now);
    // First attempt right away; retries are the task runner's (agenda:tasks).
    await processRefunds(shop.id, now).catch(() => undefined);
  }
  return navigate(`/reserva/${token}?cancelada=1`);
}
