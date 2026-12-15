"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getRequestShop, isSameOriginMutation } from "@/features/auth";
import { logger } from "@/lib/logger";
import { cancelForBarberDelay, rescheduleBooking } from "@/server/booking/reschedule";
import { isPixReady } from "@/server/payments/connection";
import { processRefunds, refundBookingDeposit } from "@/server/payments/refunds";

import { manageFormSchema, RESCHEDULE_MESSAGES, rescheduleFormSchema, type BookingActionResult } from "./contracts";

type Navigate = BookingActionResult<{ redirectTo: string }>;
const failure = (code: string): Navigate => ({ ok: false, error: { code, message: RESCHEDULE_MESSAGES[code] ?? RESCHEDULE_MESSAGES.bad_request! } });

async function navigate(target: string): Promise<Navigate> {
  if ((await headers()).has("next-action")) return { ok: true, data: { redirectTo: target } };
  redirect(target);
}

/** Reschedule from the private link (Jp, 14/12). The shop comes from the Host; the token is never logged. */
export async function rescheduleBookingAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return failure("bad_request");
  const shop = await getRequestShop();
  const parsed = rescheduleFormSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !parsed.success) return failure(parsed.success ? "bad_request" : "invalid_input");
  const { token, data, horario, atraso } = parsed.data;
  try {
    const result = await rescheduleBooking(shop.id, { token, date: data, startsAt: horario, barberDelay: atraso === "sim" }, new Date(), await isPixReady(shop.id));
    if (!result.ok) return failure(result.error);
  } catch (error) {
    logger.error({ area: "reserva", acao: "remarcar", erro: error instanceof Error ? error.name : "desconhecido" }, "falha ao remarcar");
    return failure("bad_request");
  }
  return navigate(`/reserva/${token}?remarcada=1`);
}

/** Barber delay, the other compensation: cancel with the deposit back in full. */
export async function delayRefundAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return failure("bad_request");
  const shop = await getRequestShop();
  const parsed = manageFormSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !parsed.success) return failure("bad_request");
  const now = new Date();
  const result = await cancelForBarberDelay(shop.id, parsed.data.token, now);
  if (!result.ok) return failure(result.error);
  if (result.data.refundCents > 0) {
    await refundBookingDeposit(shop.id, result.data.booking.id, "full", now);
    await processRefunds(shop.id, now).catch(() => undefined);
  }
  return navigate(`/reserva/${parsed.data.token}?cancelada=1`);
}
