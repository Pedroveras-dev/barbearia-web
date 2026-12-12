"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { createBookingAction } from "../actions";
import { CONSENT_TEXT } from "../contracts";
import type { SlotChoice } from "../server/public";

type Props = { barberId: string; serviceId: string; date: string; slots: SlotChoice[]; depositNote: string | null };

/**
 * Last step: pick a free time and say who you are. Works without JavaScript
 * (native POST); with it, what was typed survives a server error.
 */
export function BookingForm({ barberId, serviceId, date, slots, depositNote }: Props) {
  const { state, pending, formProps } = useActionForm(createBookingAction);
  const legend = useId();
  const consent = useId();

  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-6">
      <input type="hidden" name="barbeiro" value={barberId} />
      <input type="hidden" name="servico" value={serviceId} />
      <input type="hidden" name="data" value={date} />
      <fieldset className="flex flex-col gap-3" aria-describedby={legend}>
        <legend id={legend} className="font-medium">
          Horário
        </legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {slots.map((slot, i) => (
            <label key={slot.value} className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-ui border border-muted has-[:checked]:border-2 has-[:checked]:border-foreground has-[:checked]:font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-3">
              <input type="radio" name="horario" value={slot.value} required defaultChecked={i === 0 && slots.length === 1} className="sr-only" />
              {slot.label}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField label="Seu nome" name="nome" autoComplete="name" required minLength={2} maxLength={80} />
      <TextField label="Telefone com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="tel" required hint="Usado só para avisos desta reserva." />
      <div className="flex gap-3">
        <input id={consent} type="checkbox" name="consentimento" value="sim" required className="mt-1 size-6 shrink-0" />
        <label htmlFor={consent} className="max-w-prose">
          {CONSENT_TEXT}
        </label>
      </div>
      {depositNote ? <Notice>{depositNote}</Notice> : null}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <div>
        <Button type="submit" size="lg" pending={pending} pendingLabel="Reservando…">
          Reservar
        </Button>
      </div>
    </ActionForm>
  );
}
