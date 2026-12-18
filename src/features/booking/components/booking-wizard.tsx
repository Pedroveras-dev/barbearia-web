"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-area-field";
import { WheelPicker } from "@/components/ui/wheel-picker";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { createBookingAction } from "../actions";
import { bookingHref } from "../contracts";
import type { BarberChoice, BookingPage, SlotChoice } from "../server/public";
import { useGateCustomer } from "./customer-gate";
import { Stepper, type StepId } from "./wizard-stepper";
import { BarberStep, ServiceStep, uniqueServices } from "./wizard-choices";

type Page = Extract<BookingPage, { status: "choose" }>;
type Slots = { status: "loading" } | { status: "ok"; slots: SlotChoice[] } | { status: "error"; message: string };

const FETCH_ERROR = "Não foi possível buscar os horários agora.";

/** Free starts of one day, once per key (a second ask waits for the first); the booking re-checks the start anyway. */
function requestSlots(cache: Map<string, SlotChoice[]>, inflight: Map<string, Promise<SlotChoice[]>>, barberId: string, serviceId: string, date: string): Promise<SlotChoice[]> {
  const key = `${barberId}|${serviceId}|${date}`;
  const known = cache.get(key);
  if (known) return Promise.resolve(known);
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = fetch(`/api/horarios?${new URLSearchParams({ barbeiro: barberId, servico: serviceId, data: date })}`, { cache: "no-store" })
    .then(async (res) => {
      const body = (await res.json()) as { slots?: SlotChoice[]; error?: { message: string } };
      if (!res.ok || !body.slots) throw new Error(body.error?.message ?? FETCH_ERROR);
      cache.set(key, body.slots);
      return body.slots;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}

/**
 * Customer booking in four steps on one screen (Jp, 17/12/2026, after the
 * Navalha & Co. reference): Serviço → Profissional → Data e hora →
 * Confirmação. Changing steps happens on the device; only the free starts of a
 * day come from GET /api/horarios. The rules stay on the server: the slots are
 * computed there and the booking re-checks the chosen start.
 */
export function BookingWizard({ page }: { page: Page }) {
  const pre = page.selected;
  const [serviceId, setServiceId] = useState<string | null>(pre?.service.serviceId ?? null);
  const [barber, setBarber] = useState<BarberChoice | null>(pre?.barber ?? null);
  const [date, setDate] = useState(pre?.date ?? page.dates[0]?.value ?? "");
  const [time, setTime] = useState<SlotChoice | null>(null);
  const [step, setStep] = useState<StepId>(pre ? "horario" : "servico");
  const cache = useRef(new Map<string, SlotChoice[]>(pre ? [[`${pre.barber.barberId}|${pre.service.serviceId}|${pre.date}`, pre.slots]] : []));
  const [slots, setSlots] = useState<Slots>({ status: "loading" });
  const inflight = useRef(new Map<string, Promise<SlotChoice[]>>());
  const heading = useRef<HTMLHeadingElement>(null);

  const services = uniqueServices(page.barbers);
  const barbersFor = (id: string) => page.barbers.filter((b) => b.services.some((s) => s.serviceId === id));
  const service = barber?.services.find((s) => s.serviceId === serviceId) ?? null;

  // Keep the URL shareable and reload-safe without a server round trip.
  useEffect(() => {
    const href = bookingHref({ barbeiro: barber?.barberId ?? undefined, servico: serviceId ?? undefined, data: barber ? date : undefined });
    window.history.replaceState(window.history.state, "", href);
  }, [barber, serviceId, date]);

  useEffect(() => {
    if (!barber || !serviceId || !date) return;
    const known = cache.current.get(`${barber.barberId}|${serviceId}|${date}`);
    if (known) {
      setSlots({ status: "ok", slots: known });
      return;
    }
    let live = true;
    setSlots({ status: "loading" });
    requestSlots(cache.current, inflight.current, barber.barberId, serviceId, date)
      .then((list) => {
        if (live) setSlots({ status: "ok", slots: list });
        // The next day in the background, so switching days is instant too.
        const next = page.dates[page.dates.findIndex((d) => d.value === date) + 1]?.value;
        if (next) requestSlots(cache.current, inflight.current, barber.barberId, serviceId, next).catch(() => undefined);
      })
      .catch((e: unknown) => live && setSlots({ status: "error", message: e instanceof Error ? e.message : FETCH_ERROR }));
    return () => {
      live = false;
    };
  }, [barber, serviceId, date, page.dates]);

  const go = (next: StepId) => {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const chooseService = (id: string) => {
    setServiceId(id);
    setTime(null);
    const options = barbersFor(id);
    if (options.length === 1) {
      setBarber(options[0] ?? null);
      go("horario");
    } else {
      setBarber(null);
      go("profissional");
    }
  };
  const back = () => go(step === "confirmar" ? "horario" : step === "horario" ? (serviceId && barbersFor(serviceId).length > 1 ? "profissional" : "servico") : "servico");

  return (
    <div className="flex flex-col gap-6">
      <Stepper current={step} skipBarber={page.barbers.length === 1 || (serviceId !== null && barbersFor(serviceId).length === 1)} />
      {step === "servico" ? <ServiceStep headingRef={heading} services={services} selected={serviceId} onChoose={chooseService} /> : null}
      {step === "profissional" && serviceId ? (
        <BarberStep
          headingRef={heading}
          barbers={barbersFor(serviceId)}
          serviceId={serviceId}
          selected={barber?.barberId ?? null}
          onChoose={(b) => {
            setBarber(b);
            setTime(null);
            go("horario");
          }}
        />
      ) : null}
      <ConfirmForm
        page={page}
        step={step}
        heading={heading}
        barber={barber}
        service={service}
        date={date}
        slots={slots}
        time={time}
        onDate={(d) => {
          setDate(d);
          setTime(null);
        }}
        onTime={setTime}
        onNext={() => go("confirmar")}
      />
      {step !== "servico" ? (
        <Button type="button" variant="secondary" size="lg" onClick={back}>
          Voltar
        </Button>
      ) : null}
    </div>
  );
}

type ConfirmProps = {
  page: Page;
  step: StepId;
  heading: React.RefObject<HTMLHeadingElement | null>;
  barber: BarberChoice | null;
  service: BarberChoice["services"][number] | null;
  date: string;
  slots: Slots;
  time: SlotChoice | null;
  onDate: (date: string) => void;
  onTime: (slot: SlotChoice | null) => void;
  onNext: () => void;
};

/** "Data e hora" and "Confirmação" share one form, so the chosen radio is posted with the summary. */
function ConfirmForm({ page, step, heading, barber, service, date, slots, time, onDate, onTime, onNext }: ConfirmProps) {
  const { state, pending, formProps } = useActionForm(createBookingAction);
  const customer = useGateCustomer()?.customer ?? null;
  if (!barber || !service || (step !== "horario" && step !== "confirmar")) return null;
  const dayLabel = page.dates.find((d) => d.value === date)?.label ?? date;
  const slotList = slots.status === "ok" ? slots.slots : [];

  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-6">
      <input type="hidden" name="barbeiro" value={barber.barberId} />
      <input type="hidden" name="servico" value={service.serviceId} />
      <input type="hidden" name="data" value={date} />
      {customer ? (
        <>
          <input type="hidden" name="nome" value={customer.name} />
          <input type="hidden" name="telefone" value={customer.phone} />
        </>
      ) : null}

      <section hidden={step !== "horario"} aria-labelledby="passo-horario" className="flex flex-col gap-5">
        <h2 id="passo-horario" ref={step === "horario" ? heading : undefined} tabIndex={-1} className="text-xl font-semibold outline-none">
          Data e hora
        </h2>
        <p className="text-muted">
          {service.name} com {barber.name} · {service.duration} · {service.price}
        </p>
        <ul aria-label="Dia" className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2">
          {page.dates.map((d) => (
            <li key={d.value} className="shrink-0 snap-start">
              <button
                type="button"
                aria-pressed={d.value === date}
                onClick={() => onDate(d.value)}
                className={`min-h-11 rounded-ui border px-4 font-semibold capitalize ${d.value === date ? "border-primary bg-primary text-on-primary" : "border-muted bg-background"}`}
              >
                {d.label}
              </button>
            </li>
          ))}
        </ul>
        <div aria-live="polite" aria-busy={slots.status === "loading"}>
          {slots.status === "loading" ? <p className="py-10 text-center text-muted">Buscando horários livres…</p> : null}
          {slots.status === "error" ? <Notice tone="error">{slots.message}</Notice> : null}
          {slots.status === "ok" && slotList.length === 0 ? <Notice>Não há horários livres neste dia. Escolha outro dia acima.</Notice> : null}
        </div>
        {slots.status === "ok" && slotList.length > 0 ? (
          <div
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              if (input.name === "horario") onTime(slotList.find((s) => s.value === input.value) ?? null);
            }}
          >
            <WheelPicker key={date} name="horario" legend="Horário" options={slotList} hint="Deslize até o horário." />
          </div>
        ) : null}
        {slots.status === "ok" && slotList.length > 0 ? (
          <Button
            type="button"
            size="lg"
            onClick={() => {
              if (!time) onTime(slotList[0] ?? null);
              onNext();
            }}
          >
            Continuar
          </Button>
        ) : null}
      </section>

      {step === "confirmar" ? (
        <section aria-labelledby="passo-confirmar" className="flex flex-col gap-5">
          <h2 id="passo-confirmar" ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            Confirmação
          </h2>
          <dl className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
            <Row label="Serviço" value={service.name} />
            <Row label="Profissional" value={barber.name} />
            <Row label="Data e hora" value={`${dayLabel}, às ${(time ?? slotList[0])?.label ?? ""}`} />
            {customer ? <Row label="Cliente" value={customer.name} /> : null}
            <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3 text-lg font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{service.price}</dd>
            </div>
          </dl>
          {page.deposit ? <Notice>{`Para garantir o horário, pedimos um sinal de ${page.deposit.percent}% por Pix, pago em até ${page.deposit.holdMinutes} minutos. O sinal é descontado do preço no dia.`}</Notice> : null}
          <TextAreaField label="Observação (opcional)" name="observacao" maxLength={300} hint="Ex.: corte e barba, chego de moto. Só a barbearia vê." />
          <div aria-live="polite">
            {state && !state.ok ? (
              <Notice tone="error">
                {state.error.message}
                {state.error.code === "limit_reached" ? (
                  <>
                    {" "}
                    <Link href="/minhas-reservas" className="font-semibold underline underline-offset-4">
                      Ver minhas reservas
                    </Link>
                  </>
                ) : null}
              </Notice>
            ) : null}
          </div>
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
