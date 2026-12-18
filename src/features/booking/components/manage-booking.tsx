"use client";

import { Button, buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { cancelBookingAction } from "../actions";
import type { ManagedBooking } from "../server/public";

/** The customer's private page: details and, while allowed, the cancellation. */
export function ManageBooking({ token, view, cancelledNow, notifyShop = null }: { token: string; view: ManagedBooking; cancelledNow: boolean; notifyShop?: string | null }) {
  const { state, pending, formProps } = useActionForm(cancelBookingAction);

  return (
    <div className="flex flex-col gap-6">
      {cancelledNow ? <Notice tone="success">Reserva cancelada. O horário foi liberado.</Notice> : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted">Situação</dt>
        <dd className="font-semibold">{view.stateLabel}</dd>
        <dt className="text-muted">Quando</dt>
        <dd>{view.when}</dd>
        <dt className="text-muted">Com</dt>
        <dd>{view.barber}</dd>
        <dt className="text-muted">Serviço</dt>
        <dd>
          {view.service} · {view.price}
          {view.discount ? ` (já com ${view.discount} de desconto pelo atraso)` : null}
        </dd>
        {view.deposit ? (
          <>
            <dt className="text-muted">Sinal</dt>
            <dd>{view.deposit} (descontado do preço no dia)</dd>
          </>
        ) : null}
      </dl>
      <Notice>Guarde o endereço desta página: é por ele que você consulta ou cancela a reserva. Neste aparelho, ela também fica em “Minhas reservas”. Não compartilhe.</Notice>
      {notifyShop && view.state === "booked" ? (
        <a href={notifyShop} target="_blank" rel="noopener noreferrer" className={`${buttonClasses("secondary", "lg")} self-start`}>
          Avisar a barbearia no WhatsApp
        </a>
      ) : null}
      {view.cancellable ? (
        <ActionForm formProps={formProps} className="flex flex-col gap-3">
          <input type="hidden" name="token" value={token} />
          {view.deposit && !view.awaitingPayment ? (
            <p className="max-w-prose text-muted">Cancelando até 50 minutos antes do horário, o sinal é devolvido inteiro. Depois disso, o sinal fica com a barbearia.</p>
          ) : null}
          <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
          <div>
            <Button type="submit" variant="secondary" size="lg" pending={pending} pendingLabel="Cancelando…">
              Cancelar reserva
            </Button>
          </div>
        </ActionForm>
      ) : null}
    </div>
  );
}
