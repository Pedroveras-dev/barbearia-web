"use client";

import Link from "next/link";
import { useId } from "react";

import { Button, buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { delayRefundAction, rescheduleBookingAction } from "../reschedule-actions";
import type { RescheduleView } from "../server/reschedule-view";

/**
 * Reschedule on the private page (Jp, 14/12): same barber and service, any
 * free start, as many times as the customer wants. After a barber delay it
 * shows the two compensations side by side; only one can be used.
 */
export function ReschedulePanel({ token, view, hasDeposit }: { token: string; view: RescheduleView; hasDeposit: boolean }) {
  const move = useActionForm(rescheduleBookingAction);
  const refund = useActionForm(delayRefundAction);
  const legend = useId();
  const base = `/reserva/${token}?remarcar=1`;
  const delayed = view.mode === "barber_delay";

  return (
    <section aria-labelledby="remarcar" className="flex flex-col gap-4">
      <h2 id="remarcar" className="scroll-mt-4 text-title font-semibold">
        {delayed ? "Atendimento atrasado" : "Remarcar"}
      </h2>
      <p className="max-w-prose text-muted">{view.note}</p>

      {delayed && hasDeposit ? (
        <ActionForm formProps={refund.formProps} className="flex flex-col gap-3">
          <input type="hidden" name="token" value={token} />
          <div aria-live="polite">{refund.state && !refund.state.ok ? <Notice tone="error">{refund.state.error.message}</Notice> : null}</div>
          <div>
            <Button type="submit" variant="secondary" size="lg" pending={refund.pending} pendingLabel="Cancelando…">
              Cancelar e receber o sinal de volta
            </Button>
          </div>
        </ActionForm>
      ) : null}

      {view.date === null ? (
        <div>
          <Link href={`${base}#remarcar`} className={buttonClasses("secondary", "lg")}>
            {delayed ? "Remarcar com desconto" : "Escolher novo horário"}
          </Link>
        </div>
      ) : (
        <>
          <ul className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-2" aria-label="Dia">
            {view.dates.map((d) => (
              <li key={d.value} className="shrink-0 snap-start">
                <Link
                  href={`${base}&data=${d.value}#remarcar`}
                  aria-current={d.value === view.date ? "date" : undefined}
                  className={buttonClasses(d.value === view.date ? "primary" : "secondary", "md", "capitalize")}
                >
                  {d.label}
                </Link>
              </li>
            ))}
          </ul>
          {view.slots.length === 0 ? (
            <Notice>Não há horários livres neste dia. Escolha outro dia acima.</Notice>
          ) : (
            <ActionForm key={view.date} formProps={move.formProps} className="flex flex-col gap-4">
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="data" value={view.date} />
              <input type="hidden" name="atraso" value={delayed ? "sim" : "nao"} />
              <fieldset className="flex flex-col gap-3" aria-describedby={legend}>
                <legend id={legend} className="pb-3 font-medium">
                  Novo horário
                </legend>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {view.slots.map((slot) => (
                    <label
                      key={slot.value}
                      className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-ui border border-muted has-[:checked]:border-2 has-[:checked]:border-foreground has-[:checked]:font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-3"
                    >
                      <input type="radio" name="horario" value={slot.value} required className="sr-only" />
                      {slot.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div aria-live="polite">{move.state && !move.state.ok ? <Notice tone="error">{move.state.error.message}</Notice> : null}</div>
              <div>
                <Button type="submit" size="lg" pending={move.pending} pendingLabel="Remarcando…">
                  Remarcar para este horário
                </Button>
              </div>
            </ActionForm>
          )}
        </>
      )}
    </section>
  );
}
