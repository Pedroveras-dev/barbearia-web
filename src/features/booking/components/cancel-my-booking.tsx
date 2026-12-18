"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { cancelMyBookingAction } from "../actions";

/** One tap, checked on the server: the booking must belong to the signed-in account. */
export function CancelMyBooking({ bookingId, depositNote }: { bookingId: string; depositNote: boolean }) {
  const { state, pending, formProps } = useActionForm(cancelMyBookingAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-2">
      <input type="hidden" name="reserva" value={bookingId} />
      {depositNote ? <p className="text-sm text-muted">Cancelando até 50 minutos antes do horário, o sinal é devolvido inteiro.</p> : null}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <div>
        <Button type="submit" variant="secondary" size="lg" pending={pending} pendingLabel="Cancelando…">
          Cancelar reserva
        </Button>
      </div>
    </ActionForm>
  );
}
