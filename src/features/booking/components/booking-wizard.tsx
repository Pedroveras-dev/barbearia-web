"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { bookingHref } from "../contracts";
import type { BarberChoice, BookingPage, GridSlot } from "../server/public";
import { ConfirmForm, type GridState } from "./confirm-step";
import { Stepper, type StepId } from "./wizard-stepper";
import { BarberStep, ServiceStep, uniqueServices } from "./wizard-choices";

type Page = Extract<BookingPage, { status: "choose" }>;

const FETCH_ERROR = "Não foi possível buscar os horários agora.";

/** The day's grid, once per key (a second ask waits for the first); the booking re-checks the start anyway. */
function requestGrid(cache: Map<string, GridSlot[]>, inflight: Map<string, Promise<GridSlot[]>>, barberId: string, serviceId: string, date: string): Promise<GridSlot[]> {
  const key = `${barberId}|${serviceId}|${date}`;
  const known = cache.get(key);
  if (known) return Promise.resolve(known);
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = fetch(`/api/horarios?${new URLSearchParams({ barbeiro: barberId, servico: serviceId, data: date })}`, { cache: "no-store" })
    .then(async (res) => {
      const body = (await res.json()) as { grid?: GridSlot[]; error?: { message: string } };
      if (!res.ok || !body.grid) throw new Error(body.error?.message ?? FETCH_ERROR);
      cache.set(key, body.grid);
      return body.grid;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}

/**
 * Customer booking in four steps on one screen, as in the Figma prototype
 * (C5 Serviço → C6 Profissional → C7 Data e hora → C8 Confirmação). Only the
 * day's grid comes from GET /api/horarios; the rules stay on the server.
 */
export function BookingWizard({ page }: { page: Page }) {
  const pre = page.selected;
  const [serviceId, setServiceId] = useState<string | null>(pre?.service.serviceId ?? null);
  const [barber, setBarber] = useState<BarberChoice | null>(pre?.barber ?? null);
  const [date, setDate] = useState(pre?.date ?? page.dates[0]?.value ?? "");
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState<StepId>(pre ? "horario" : "servico");
  const cache = useRef(new Map<string, GridSlot[]>(pre ? [[`${pre.barber.barberId}|${pre.service.serviceId}|${pre.date}`, pre.grid]] : []));
  const [grid, setGrid] = useState<GridState>({ status: "loading" });
  const inflight = useRef(new Map<string, Promise<GridSlot[]>>());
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
      setGrid({ status: "ok", grid: known });
      return;
    }
    let live = true;
    setGrid({ status: "loading" });
    requestGrid(cache.current, inflight.current, barber.barberId, serviceId, date)
      .then((list) => {
        if (live) setGrid({ status: "ok", grid: list });
        // The next day in the background, so switching days is instant too.
        const next = page.dates[page.dates.findIndex((d) => d.value === date) + 1]?.value;
        if (next) requestGrid(cache.current, inflight.current, barber.barberId, serviceId, next).catch(() => undefined);
      })
      .catch((e: unknown) => live && setGrid({ status: "error", message: e instanceof Error ? e.message : FETCH_ERROR }));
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
        grid={grid}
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
