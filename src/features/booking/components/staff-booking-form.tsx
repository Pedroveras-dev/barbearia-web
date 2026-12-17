"use client";

import Link from "next/link";
import { useId } from "react";

import { Button, buttonClasses } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-field";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { STAFF_CONSENT_TEXT } from "../contracts";
import type { SlotChoice } from "../server/public";
import { staffBookingAction } from "../staff-actions";

type Props = { barberId: string; serviceId: string; date: string; slots: SlotChoice[] };

/**
 * The shop books for a customer. After saving: the customer's private link
 * and a button that opens WhatsApp with the message ready (the staff sends it).
 */
export function StaffBookingForm({ barberId, serviceId, date, slots }: Props) {
  const { state, pending, formProps } = useActionForm(staffBookingAction);
  const legend = useId();
  const consent = useId();

  if (state?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success">Reserva marcada para {state.data.when}.</Notice>
        <CopyField label="Link da reserva para o cliente (ver, remarcar ou cancelar)" value={state.data.link} />
        <div className="flex flex-wrap gap-3">
          {state.data.whatsapp ? (
            <a href={state.data.whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary", "lg")}>
              Enviar no WhatsApp do cliente
            </a>
          ) : null}
          <Link href="/painel/agenda/nova-reserva" className={buttonClasses("secondary", "lg")}>
            Marcar outra
          </Link>
        </div>
      </div>
    );
  }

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
      <TextField label="Nome do cliente" name="nome" autoComplete="off" required minLength={2} maxLength={80} />
      <TextField label="Telefone do cliente com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="off" required hint="Para mandar o link da reserva pelo WhatsApp." />
      <div className="flex gap-3">
        <input id={consent} type="checkbox" name="consentimento" value="sim" required className="mt-1 size-6 shrink-0" />
        <label htmlFor={consent} className="max-w-prose">
          {STAFF_CONSENT_TEXT}
        </label>
      </div>
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <div>
        <Button type="submit" size="lg" pending={pending} pendingLabel="Marcando…">
          Marcar reserva
        </Button>
      </div>
    </ActionForm>
  );
}
