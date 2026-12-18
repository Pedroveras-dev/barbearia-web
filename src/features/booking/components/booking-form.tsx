"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-area-field";
import { TextField } from "@/components/ui/text-field";
import { WheelPicker } from "@/components/ui/wheel-picker";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { createBookingAction } from "../actions";
import { CONSENT_TEXT } from "../contracts";
import type { SlotChoice } from "../server/public";
import { useGateCustomer } from "./customer-gate";

type Props = { barberId: string; serviceId: string; date: string; slots: SlotChoice[]; depositNote: string | null };

/**
 * Last step: slide to a free time, add an optional note, book. Name and phone
 * come from the first step (CustomerGate); without it (no JavaScript) the
 * form asks for them here. A native POST works without JavaScript.
 */
export function BookingForm({ barberId, serviceId, date, slots, depositNote }: Props) {
  const { state, pending, formProps } = useActionForm(createBookingAction);
  const gate = useGateCustomer();
  const customer = gate?.customer ?? null;

  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-6">
      <input type="hidden" name="barbeiro" value={barberId} />
      <input type="hidden" name="servico" value={serviceId} />
      <input type="hidden" name="data" value={date} />
      <WheelPicker name="horario" legend="Horário" options={slots} hint="Deslize até o horário e confirme embaixo." />
      {customer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-ui border border-border bg-surface px-4 py-3">
          <input type="hidden" name="nome" value={customer.name} />
          <input type="hidden" name="telefone" value={customer.phone} />
          <p>
            Reservando como <strong>{customer.name}</strong> <span className="text-muted">· {customer.phone}</span>
          </p>
          <button type="button" onClick={gate?.change} className="min-h-11 font-semibold underline underline-offset-4">
            Alterar
          </button>
        </div>
      ) : (
        <>
          <TextField label="Seu nome" name="nome" autoComplete="name" required minLength={2} maxLength={80} />
          <TextField label="Telefone com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="tel" required />
        </>
      )}
      <TextAreaField label="Observação (opcional)" name="observacao" maxLength={300} hint="Ex.: corte e barba, chego de moto. Só a barbearia vê." />
      {customer ? null : <p className="text-sm text-muted">{CONSENT_TEXT}</p>}
      {depositNote ? <Notice>{depositNote}</Notice> : null}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <Button type="submit" size="lg" pending={pending} pendingLabel="Reservando…">
        Reservar
      </Button>
    </ActionForm>
  );
}
