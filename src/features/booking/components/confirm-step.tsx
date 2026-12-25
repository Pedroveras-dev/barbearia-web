"use client";

import { useState, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-area-field";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";
import { formatBrl, percentCeil } from "@/lib/money";

import { createBookingAction } from "../actions";
import type { BarberChoice, BookingPage, GridSlot } from "../server/public";
import { useGateCustomer } from "./customer-gate";
import { TimeGrid } from "./time-grid";
import type { StepId } from "./wizard-stepper";

type Page = Extract<BookingPage, { status: "choose" }>;
export type GridState = { status: "loading" } | { status: "ok"; grid: GridSlot[] } | { status: "error"; message: string };

type Props = {
  page: Page;
  step: StepId;
  heading: RefObject<HTMLHeadingElement | null>;
  barber: BarberChoice | null;
  service: BarberChoice["services"][number] | null;
  date: string;
  grid: GridState;
  time: string | null;
  onDate: (date: string) => void;
  onTime: (value: string | null) => void;
  onNext: () => void;
};

const CHIP = "inline-flex h-11 items-center rounded-ui border px-4 text-base font-medium whitespace-nowrap capitalize";

/**
 * "Data e hora" (Figma C7) and "Confirmação" (C8) share one form, so the
 * chosen time is posted with the summary. The server re-checks the start.
 */
export function ConfirmForm({ page, step, heading, barber, service, date, grid, time, onDate, onTime, onNext }: Props) {
  const { state, pending, formProps } = useActionForm(createBookingAction);
  const customer = useGateCustomer()?.customer ?? null;
  const [missing, setMissing] = useState(false);
  if (!barber || !service || (step !== "horario" && step !== "confirmar")) return null;
  const slots = grid.status === "ok" ? grid.grid : [];
  const free = slots.filter((s) => s.free);
  const chosen = free.find((s) => s.value === time) ?? null;
  const when = chosen ? `${(page.dates.find((d) => d.value === date)?.label ?? date).replace(/^./, (c) => c.toUpperCase())}, às ${chosen.label}` : "";

  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-6">
      <input type="hidden" name="barbeiro" value={barber.barberId} />
      <input type="hidden" name="servico" value={service.serviceId} />
      <input type="hidden" name="data" value={date} />
      {step === "confirmar" && chosen ? <input type="hidden" name="horario" value={chosen.value} /> : null}
      {customer ? (
        <>
          <input type="hidden" name="nome" value={customer.name} />
          <input type="hidden" name="telefone" value={customer.phone} />
        </>
      ) : null}

      {step === "horario" ? (
        <section aria-labelledby="passo-horario" data-step="" className="flex flex-col gap-5">
          <h2 id="passo-horario" ref={heading} tabIndex={-1} className="text-title-3 font-semibold outline-none">
            Data e hora
          </h2>
          <p className="text-base text-muted">
            {service.name} com {barber.name} · {service.duration} · {service.price}
          </p>
          <ul aria-label="Dia" className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4">
            {page.dates.map((d) => (
              <li key={d.value} className="shrink-0 snap-start">
                <button type="button" aria-pressed={d.value === date} onClick={() => onDate(d.value)} className={`${CHIP} ${d.value === date ? "border-primary bg-primary text-on-primary" : "border-muted bg-surface"}`}>
                  {d.label}
                </button>
              </li>
            ))}
          </ul>
          <div aria-live="polite" aria-busy={grid.status === "loading"}>
            {grid.status === "loading" ? <p className="py-10 text-center text-muted">Buscando horários livres…</p> : null}
            {grid.status === "error" ? <Notice tone="error">{grid.message}</Notice> : null}
            {grid.status === "ok" && free.length === 0 ? <Notice>Não há horários livres neste dia. Escolha outro dia acima.</Notice> : null}
          </div>
          {free.length > 0 ? (
            <>
              <TimeGrid
                key={date}
                name="horario"
                slots={slots}
                value={time}
                onChoose={(v) => {
                  setMissing(false);
                  onTime(v);
                }}
              />
              {missing ? <Notice tone="alert">Escolha um horário livre para continuar.</Notice> : null}
              <Button type="button" size="lg" onClick={() => (chosen ? onNext() : setMissing(true))}>
                Continuar
              </Button>
            </>
          ) : null}
        </section>
      ) : null}

      {step === "confirmar" && chosen ? (
        <section aria-labelledby="passo-confirmar" data-step="" className="flex flex-col gap-5">
          <h2 id="passo-confirmar" ref={heading} tabIndex={-1} className="text-title-3 font-semibold outline-none">
            Confirmação
          </h2>
          <dl className="flex flex-col gap-3 border-t-2 border-foreground py-4">
            <Row label="Serviço" value={service.name} />
            <Row label="Profissional" value={barber.name} />
            <Row label="Data e hora" value={when} />
            {customer ? <Row label="Cliente" value={customer.name} /> : null}
            <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3 text-title-3 font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{service.price}</dd>
            </div>
          </dl>
          {page.deposit ? (
            <div className="flex flex-col gap-1 rounded-card bg-surface px-4 py-3">
              <p className="text-base font-semibold">Sinal agora por Pix: {formatBrl(percentCeil(service.priceCents, page.deposit.percent))}</p>
              <p className="text-sm text-muted">{`${page.deposit.percent}% do valor, pago em até ${page.deposit.holdMinutes} minutos. Descontado do preço no dia.`}</p>
            </div>
          ) : null}
          <TextAreaField label="Observação (opcional)" name="observacao" maxLength={300} hint="Ex.: corte e barba, chego de moto. Só a barbearia vê." />
          <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
          <Button type="submit" size="lg" pending={pending} pendingLabel="Reservando…">
            Confirmar reserva
          </Button>
        </section>
      ) : null}
    </ActionForm>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}
