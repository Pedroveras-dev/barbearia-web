"use client";

import Link from "next/link";

import { Button, buttonClasses } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-field";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-area-field";
import { TextField } from "@/components/ui/text-field";
import { WheelPicker } from "@/components/ui/wheel-picker";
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

  if (state?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success">Reserva marcada para {state.data.when}.</Notice>
        <CopyField label="Link da reserva para o cliente (ver, remarcar ou cancelar)" value={state.data.link} />
        <div className="flex flex-wrap gap-3">
          {state.data.whatsapp ? (
            <a href={state.data.whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary", "lg")}>
              {state.data.toCustomer ? "Enviar no WhatsApp do cliente" : "Enviar pelo WhatsApp (escolher contato)"}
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
      <WheelPicker name="horario" legend="Horário" options={slots} hint="Deslize até o horário." />
      <TextField label="Nome do cliente" name="nome" autoComplete="off" required minLength={2} maxLength={80} />
      <TextField label="Telefone do cliente (opcional)" name="telefone" type="tel" inputMode="tel" autoComplete="off" hint="Com DDD. Serve para mandar o link da reserva pelo WhatsApp." />
      <TextAreaField label="Observação (opcional)" name="observacao" maxLength={300} />
      <p className="text-sm text-muted">{STAFF_CONSENT_TEXT}</p>
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <div>
        <Button type="submit" size="lg" pending={pending} pendingLabel="Marcando…">
          Marcar reserva
        </Button>
      </div>
    </ActionForm>
  );
}
