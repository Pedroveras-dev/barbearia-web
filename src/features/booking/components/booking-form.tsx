"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-area-field";
import { WheelPicker } from "@/components/ui/wheel-picker";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { createBookingAction } from "../actions";
import type { SlotChoice } from "../server/public";

type Props = { barberId: string; serviceId: string; date: string; slots: SlotChoice[]; depositNote: string | null; customerName: string };

/**
 * Last step: slide to a free time, add an optional note, book. Name and phone
 * are the signed-in account's. A native POST works without JavaScript.
 */
export function BookingForm({ barberId, serviceId, date, slots, depositNote, customerName }: Props) {
  const { state, pending, formProps } = useActionForm(createBookingAction);

  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-6">
      <input type="hidden" name="barbeiro" value={barberId} />
      <input type="hidden" name="servico" value={serviceId} />
      <input type="hidden" name="data" value={date} />
      <WheelPicker name="horario" legend="Horário" options={slots} hint="Deslize até o horário e confirme embaixo." />
      <p className="rounded-ui border border-border bg-surface px-4 py-3">
        Reservando como <strong>{customerName}</strong>
      </p>
      <TextAreaField label="Observação (opcional)" name="observacao" maxLength={300} hint="Ex.: corte e barba, chego de moto. Só a barbearia vê." />
      {depositNote ? <Notice>{depositNote}</Notice> : null}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <Button type="submit" size="lg" pending={pending} pendingLabel="Reservando…">
        Reservar
      </Button>
    </ActionForm>
  );
}
