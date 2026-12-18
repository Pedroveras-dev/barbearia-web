"use client";

import Link from "next/link";
import { useId } from "react";

import { Button, buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { operateAction, walkInAction } from "../actions";
import type { BarberQueue, DayBooking, UpcomingDay } from "../server/panel";

/** One operation = one small form (works without JavaScript); 56 px buttons (guide, barber panel). */
function Operate({ id, action, label, pendingLabel, variant = "primary", reason, minutes }: { id: string; action: string; label: string; pendingLabel: string; variant?: "primary" | "secondary"; reason?: string; minutes?: number }) {
  const { state, pending, formProps } = useActionForm(operateAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={action} />
      {reason ? <TextField label={reason} name="motivo" required minLength={3} maxLength={200} /> : null}
      {minutes !== undefined ? <TextField label="Minutos do atendimento" name="minutos" type="number" inputMode="numeric" min={5} max={480} defaultValue={minutes} required /> : null}
      <Button type="submit" size="lg" variant={variant} pending={pending} pendingLabel={pendingLabel}>
        {label}
      </Button>
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
    </ActionForm>
  );
}

function BookingCard({ booking }: { booking: DayBooking }) {
  return (
    <li className="flex flex-col gap-3 rounded-ui border border-muted p-4">
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-lg font-semibold">{booking.time}</span>
        <span className="font-medium">{booking.stateLabel}</span>
      </p>
      <p>
        {booking.customer}
        {booking.phone ? <span className="text-muted"> · {booking.phone}</span> : null}
      </p>
      <p className="text-muted">
        {booking.service} · {booking.barber}
        {booking.deposit ? ` · sinal ${booking.deposit}` : ""}
      </p>
      {booking.note ? <p className="rounded-ui bg-surface px-3 py-2 text-sm">Observação: {booking.note}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {booking.state === "booked" ? <Operate id={booking.id} action="chegou" label="Cheguei" pendingLabel="Registrando…" /> : null}
        {booking.state === "arrived" ? <Operate id={booking.id} action="desfazer" label="Desfazer chegada" pendingLabel="Desfazendo…" variant="secondary" reason="Motivo para desfazer" /> : null}
        {booking.state === "booked" || booking.state === "arrived" || booking.state === "pending_payment" ? (
          <Link href={`/painel/reserva/${booking.id}/cancelar`} className={buttonClasses("secondary", "lg")}>
            Cancelar corte
          </Link>
        ) : null}
        {booking.forgivable ? (
          <details className="sm:col-span-2">
            <summary className="flex min-h-14 cursor-pointer items-center font-semibold underline underline-offset-4">Perdoar (devolver o sinal)</summary>
            <div className="pt-3">
              <Operate id={booking.id} action="perdoar" label="Confirmar perdão" pendingLabel="Registrando…" variant="secondary" reason="Motivo do perdão" />
              <p className="pt-2 text-sm text-muted">Devolve o sinal inteiro e tira o sinal maior da próxima reserva deste cliente.</p>
            </div>
          </details>
        ) : null}
      </div>
    </li>
  );
}

function QueueCard({ queue }: { queue: BarberQueue }) {
  return (
    <section aria-labelledby={`fila-${queue.barberId}`} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 id={`fila-${queue.barberId}`} className="text-lg font-semibold">
          {queue.barber}
          <span className="sr-only">: espera estimada de {queue.waitMinutes} min</span>
        </h3>
        <p aria-hidden="true" className="flex shrink-0 flex-col items-end leading-none">
          <span className="text-3xl font-semibold tabular-nums">{queue.waitMinutes}</span>
          <span className="text-sm text-muted">min de espera</span>
        </p>
      </div>
      {queue.items.length === 0 ? <p className="text-muted">Ninguém na fila.</p> : <p className="text-sm text-muted">{queue.items.length === 1 ? "1 pessoa" : `${queue.items.length} pessoas`} na fila</p>}
      <ol className="flex flex-col gap-3">
        {queue.items.map((item) => (
          <li key={item.id} className="flex flex-col gap-3 rounded-ui border border-border bg-background p-4">
            <p className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold">{item.customer}</span>
              <span>{item.state === "in_service" ? `Em atendimento desde ${item.startedAt}` : "Aguardando"}</span>
            </p>
            <p className="text-muted">
              {item.durationMinutes} min · {item.source === "booking" ? "reserva" : "chegou sem reserva"}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {item.state === "waiting" ? <Operate id={item.id} action="iniciar" label="Iniciar atendimento" pendingLabel="Iniciando…" /> : <Operate id={item.id} action="finalizar" label="Finalizar corte" pendingLabel="Finalizando…" />}
              <details>
                <summary className="flex min-h-14 cursor-pointer items-center font-semibold underline underline-offset-4">Ajustar tempo</summary>
                <div className="pt-3">
                  <Operate id={item.id} action="ajustar" label="Salvar tempo" pendingLabel="Salvando…" variant="secondary" minutes={item.durationMinutes} />
                </div>
              </details>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const DURATIONS = [15, 30, 45, 60] as const;

/** Duration in one tap: a radio group shown as a segmented control (30 min preselected). */
function Durations() {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-2 font-semibold">Tempo do atendimento</legend>
      <div className="grid grid-cols-4 gap-2">
        {DURATIONS.map((m) => (
          <label key={m} className="relative">
            <input type="radio" name="minutos" value={m} defaultChecked={m === 30} className="peer sr-only" id={`${name}-${m}`} />
            <span className="flex min-h-14 cursor-pointer items-center justify-center rounded-ui border border-muted font-semibold tabular-nums peer-checked:border-2 peer-checked:border-foreground peer-checked:bg-surface peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-solid peer-focus-visible:outline-focus">
              {m} min
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function WalkIn() {
  const counted = useActionForm(walkInAction);
  const identified = useActionForm(walkInAction);
  return (
    <section aria-labelledby="sem-reserva" className="flex flex-col gap-4">
      <h2 id="sem-reserva" className="text-title font-semibold">
        Chegou sem reserva
      </h2>
      <ActionForm formProps={counted.formProps} className="flex flex-col gap-3">
        <input type="hidden" name="tipo" value="contar" />
        <Durations />
        <Button type="submit" size="lg" pending={counted.pending} pendingLabel="Registrando…">
          Contar atendimento
        </Button>
        <div aria-live="polite">{counted.state && !counted.state.ok ? <Notice tone="error">{counted.state.error.message}</Notice> : null}</div>
      </ActionForm>
      <details>
        <summary className="flex min-h-14 cursor-pointer items-center font-semibold underline underline-offset-4">Anotar nome e telefone</summary>
        <ActionForm formProps={identified.formProps} className="flex flex-col gap-3 pt-3">
          <input type="hidden" name="tipo" value="identificar" />
          <TextField label="Nome" name="nome" autoComplete="off" required minLength={2} maxLength={80} />
          <TextField label="Telefone com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="off" required />
          <Durations />
          <p className="text-sm text-muted">Nome e telefone ficam guardados por até 12 meses, para avisos e histórico de atendimento.</p>
          <Button type="submit" size="lg" pending={identified.pending} pendingLabel="Registrando…">
            Identificar cliente
          </Button>
          <div aria-live="polite">{identified.state && !identified.state.ok ? <Notice tone="error">{identified.state.error.message}</Notice> : null}</div>
        </ActionForm>
      </details>
    </section>
  );
}

export function DayBoard({ bookings, upcoming, queues, today }: { bookings: DayBooking[]; upcoming: UpcomingDay[]; queues: BarberQueue[]; today: string }) {
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="fila-unificada" className="flex flex-col gap-6">
        <h2 id="fila-unificada" className="text-title font-semibold">
          Fila de agora
        </h2>
        {queues.length === 0 ? <Notice>Nenhum profissional com agenda ativa. O dono cadastra os profissionais abaixo.</Notice> : queues.map((q) => <QueueCard key={q.barberId} queue={q} />)}
      </section>
      <WalkIn />
      <section aria-labelledby="reservas-hoje" className="flex flex-col gap-4">
        <h2 id="reservas-hoje" className="text-title font-semibold">
          Reservas de hoje <span className="sr-only">({today})</span>
        </h2>
        {bookings.length === 0 ? <p className="text-muted">Nenhuma reserva para hoje.</p> : null}
        <ul className="flex flex-col gap-3">
          {bookings.map((b) => (
            <BookingCard key={b.id} booking={b} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="proximas-reservas" className="flex flex-col gap-4">
        <h2 id="proximas-reservas" className="text-title font-semibold">
          Próximas reservas
        </h2>
        {upcoming.length === 0 ? <p className="text-muted">Nenhuma reserva nos próximos 7 dias.</p> : null}
        {upcoming.map((day) => (
          <div key={day.date} className="flex flex-col gap-3">
            <h3 className="font-semibold first-letter:uppercase">
              {day.label} <span className="font-normal text-muted">· {day.bookings.length === 1 ? "1 reserva" : `${day.bookings.length} reservas`}</span>
            </h3>
            <ul className="flex flex-col gap-3">
              {day.bookings.map((b) => (
                <BookingCard key={b.id} booking={b} />
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
