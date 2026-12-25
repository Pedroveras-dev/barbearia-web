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
  return (
    <div className="flex flex-col gap-8">
      {cancelledNow ? <Notice tone="success" title="Reserva cancelada.">O horário foi liberado.</Notice> : null}
      {/* Figma C9–C11 "dados-da-reserva": label column of 104 px, no card. */}
      <dl className="grid grid-cols-[104px_1fr] gap-x-4 gap-y-2 text-base">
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
      <p className="text-sm text-muted">Guarde o endereço desta página: é por ele que você consulta ou cancela a reserva. Não compartilhe.</p>
      {notifyShop && view.state === "booked" ? (
        <a href={notifyShop} target="_blank" rel="noopener noreferrer" data-press="" className={buttonClasses("secondary", "lg", "w-full")}>
          <MessageIcon />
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
    <ActionForm formProps={formProps} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      {view.deposit && !view.awaitingPayment ? (
        <p className="text-sm text-muted">Cancelando até 50 minutos antes do horário, o sinal é devolvido inteiro. Depois disso, o sinal fica com a barbearia.</p>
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
            className="w-full"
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

/** Lucide "message-circle" (Figma icon/message-circle), 24 px. */
function MessageIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
    </svg>
  );
}
