import "server-only";

import { formatBrl } from "@/lib/money";
import { formatLocalTime, localDateOf } from "@/server/agenda/time";
import { bookableDates, loadBookingContext, loadSlots } from "@/server/booking/offer";
import { rescheduleMode } from "@/server/booking/reschedule";
import type { Booking } from "@/server/db/schema-agenda";
import { isPixReady } from "@/server/payments/connection";
import { DEFAULT_PAYMENT_POLICY, delayDiscountCents, isBeforeRefundCutoff, parsePaymentPolicy } from "@/server/payments/policy";
import type { HostShop } from "@/server/tenant/resolve";

export type RescheduleView = {
  mode: "normal" | "barber_delay";
  note: string;
  date: string | null;
  dates: { value: string; label: string }[];
  slots: { value: string; label: string }[];
};

const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "short", day: "2-digit", month: "2-digit" });

/**
 * What the private page offers to reschedule, from the URL (?remarcar=1&data=…).
 * Same barber and service; only starts free now. The server checks again on submit.
 */
export async function loadRescheduleView(shop: HostShop, booking: Booking, open: boolean, wanted: string | null, now: Date): Promise<RescheduleView | null> {
  const mode = rescheduleMode(booking, now);
  if (!mode) return null;
  const policy = parsePaymentPolicy((booking.policySnapshot as { payment?: unknown } | null)?.payment);
  const paid = booking.depositCents !== null;
  const note =
    mode === "barber_delay"
      ? `O atendimento atrasou mais de 15 minutos. Você escolhe: receber o sinal de volta, ou remarcar com ${formatBrl(delayDiscountCents(booking.priceCents, policy ?? DEFAULT_PAYMENT_POLICY))} de desconto.`
      : !paid
        ? "Você pode remarcar quantas vezes quiser. Vale o preço normal do novo dia."
        : isBeforeRefundCutoff(now, booking.startsAt, policy ?? DEFAULT_PAYMENT_POLICY)
          ? "Remarcando até 50 minutos antes do horário, o sinal pago vale inteiro para a nova data. Vale o preço normal do novo dia."
          : `Faltam menos de 50 minutos: ao remarcar, a barbearia fica com ${policy?.lateRescheduleRetentionPercent ?? 50}% do sinal e o resto vale para a nova data.`;
  if (!open) return { mode, note, date: null, dates: [], slots: [] };

  const context = await loadBookingContext(shop.id, await isPixReady(shop.id));
  if (!context) return { mode, note, date: null, dates: [], slots: [] };
  const dates = bookableDates(context.config, now).slice(0, 14);
  const date = wanted && dates.includes(wanted) ? wanted : (dates[0] ?? localDateOf(now));
  const slots = (await loadSlots(shop.id, context, booking.barberUserId, booking.serviceId, date, now)) ?? [];
  return {
    mode,
    note,
    date,
    dates: dates.map((d) => ({ value: d, label: shortDate.format(new Date(`${d}T12:00:00-03:00`)) })),
    slots: slots.map((s) => ({ value: s.toISOString(), label: formatLocalTime(s) })),
  };
}
