"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { operateAction } from "../actions";
import type { DayBooking } from "../server/panel";

/**
 * "Cancelar corte" (Jp, 17/12/2026): two answers, kept apart for future fees.
 * "Cliente ausente" only after the barber's tolerance; "Cancelamento" by the
 * shop never penalizes the customer (any deposit goes back in full).
 */
export function CancelChoice({ booking }: { booking: DayBooking }) {
  const absent = useActionForm(operateAction);
  const cancel = useActionForm(operateAction);
  const canAbsent = (booking.state === "booked" || booking.state === "arrived") && booking.noShowAllowed;
  const canCancel = booking.state === "booked" || booking.state === "pending_payment";

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="op-ausente" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
        <h2 id="op-ausente" className="text-xl font-semibold">
          Cliente ausente
        </h2>
        <p className="text-muted">O cliente não veio. Fica registrado como falta, para taxas futuras.</p>
        {canAbsent ? (
          <ActionForm formProps={absent.formProps} className="flex flex-col gap-2">
            <input type="hidden" name="id" value={booking.id} />
            <input type="hidden" name="acao" value="falta" />
            <Button type="submit" size="lg" pending={absent.pending} pendingLabel="Registrando…">
              Registrar cliente ausente
            </Button>
            <div aria-live="polite">{absent.state && !absent.state.ok ? <Notice tone="error">{absent.state.error.message}</Notice> : null}</div>
          </ActionForm>
        ) : (
          <Notice>
            {booking.state === "booked" || booking.state === "arrived"
              ? `Dentro da tolerância de ${booking.toleranceMinutes} min. Liberado às ${booking.absentFrom}.`
              : "Não se aplica a esta reserva."}
          </Notice>
        )}
      </section>

      <section aria-labelledby="op-cancelamento" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
        <h2 id="op-cancelamento" className="text-xl font-semibold">
          Cancelamento
        </h2>
        <p className="text-muted">A barbearia desmarca o horário. {booking.deposit ? "O sinal volta inteiro para o cliente." : "O horário fica livre de novo."}</p>
        {canCancel ? (
          <ActionForm formProps={cancel.formProps} className="flex flex-col gap-3">
            <input type="hidden" name="id" value={booking.id} />
            <input type="hidden" name="acao" value="cancelar" />
            <TextField label="Motivo (opcional)" name="motivo" maxLength={200} />
            <Button type="submit" size="lg" variant="secondary" pending={cancel.pending} pendingLabel="Cancelando…">
              Confirmar cancelamento
            </Button>
            <div aria-live="polite">{cancel.state && !cancel.state.ok ? <Notice tone="error">{cancel.state.error.message}</Notice> : null}</div>
          </ActionForm>
        ) : (
          <Notice>O cliente já chegou ou o atendimento começou. Use “Cliente ausente” ou finalize o corte.</Notice>
        )}
      </section>
    </div>
  );
}
