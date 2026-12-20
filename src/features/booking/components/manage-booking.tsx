"use client";

import { useRef, useState, type ReactNode } from "react";

import { Button, buttonClasses } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-field";
import { Notice } from "@/components/ui/notice";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { cancelBookingAction } from "../actions";
import type { ManagedBooking } from "../server/public";

type Props = {
  token: string;
  view: ManagedBooking;
  cancelledNow: boolean;
  notifyShop?: string | null;
  /** The address of this page, to copy (the installed app has no address bar). */
  link?: string | null;
  /** The rescheduling panel: offered before the cancellation, which is the last option. */
  children?: ReactNode;
};

/** The customer's private page: when and with whom first, then what can still be done. */
export function ManageBooking({ token, view, cancelledNow, notifyShop = null, link = null, children }: Props) {
  const reserved = view.state === "booked" || view.state === "arrived";

  return (
    <div className="flex flex-col gap-6">
      {cancelledNow ? <Notice tone="success">Reserva cancelada. O horário foi liberado.</Notice> : null}
      <dl className={`grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-card border border-l-4 border-border bg-surface p-5 ${reserved ? "border-l-success" : "border-l-muted"}`}>
        <dt className="sr-only">Quando</dt>
        <dd className="col-span-2 pb-2 text-lead font-semibold first-letter:uppercase">{view.when}</dd>
        <dt className="text-muted">Situação</dt>
        <dd className="font-semibold">{view.stateLabel}</dd>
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
      <Notice>Guarde o endereço desta página: é por ele que você consulta ou cancela a reserva. Não compartilhe.</Notice>
      {notifyShop && view.state === "booked" ? (
        <a href={notifyShop} target="_blank" rel="noopener noreferrer" className={`${buttonClasses("secondary", "lg")} self-start`}>
          Avisar a barbearia no WhatsApp
        </a>
      ) : null}
      {link ? <CopyField label="Link desta reserva" value={link} /> : null}
      {children}
      {view.cancellable ? <CancelBooking token={token} view={view} /> : null}
    </div>
  );
}

/**
 * Cancelling frees the slot at once, so one tap only asks; the second one
 * cancels. Without JavaScript the first button submits the form directly.
 */
function CancelBooking({ token, view }: { token: string; view: ManagedBooking }) {
  const { state, pending, formProps } = useActionForm(cancelBookingAction);
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-3 border-t border-border pt-6">
      <input type="hidden" name="token" value={token} />
      {view.deposit && !view.awaitingPayment ? (
        <p className="max-w-prose text-muted">Cancelando até 50 minutos antes do horário, o sinal é devolvido inteiro. Depois disso, o sinal fica com a barbearia.</p>
      ) : null}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      {asking ? (
        <div role="group" aria-labelledby="confirmar-cancelamento" className="flex flex-col gap-3">
          <p id="confirmar-cancelamento" className="font-semibold">
            Cancelar a reserva de {view.when}? O horário fica livre para outra pessoa.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              size="lg"
              autoFocus
              disabled={pending}
              onClick={() => {
                setAsking(false);
                requestAnimationFrame(() => opener.current?.focus());
              }}
            >
              Manter reserva
            </Button>
            <Button type="submit" variant="secondary" size="lg" pending={pending} pendingLabel="Cancelando…">
              Sim, cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button
            ref={opener}
            type="submit"
            variant="secondary"
            size="lg"
            onClick={(event) => {
              event.preventDefault();
              setAsking(true);
            }}
          >
            Cancelar reserva
          </Button>
        </div>
      )}
    </ActionForm>
  );
}
