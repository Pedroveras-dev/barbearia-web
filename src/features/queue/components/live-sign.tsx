"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { SignSchedule } from "@/server/queue/sign-schedule";

import type { PublicQueueView } from "../types";
import { useLiveQueue, type Phase, type Snapshot } from "./use-live-queue";

export type SignSlot = { words: string; time: string; day: "hoje" | "outro"; href: string };
type Props = { initial: Snapshot | null; schedule: SignSchedule | null; next: SignSlot | null; whatsapp: string | null };

const DOT = { green: "bg-[#5FD39A]", red: "bg-[#FF8B7E]", orange: "bg-[#E2A65B]", gray: "bg-sign-muted" } as const;
const CLOCK = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" });

// Stand-in while the shop has no queue configured (the hook is then idle).
const NO_QUEUE: Snapshot = { view: { state: "stale", changesAt: null }, serverNow: new Date(0).toISOString() };

type Face = { dot: keyof typeof DOT; label: string; aside: string; number: string; unit: string };

/** Words of the Figma "letreiro" (six states) for the server's view; never a number the server did not give. */
function faceOf(view: PublicQueueView | null, phase: Phase, schedule: SignSchedule | null, whatsapp: boolean): Face | null {
  const closes = schedule?.open && schedule.closesAt ? `fecha às ${schedule.closesAt}` : "";
  const opens = schedule && !schedule.open ? schedule.opensAt : null;
  if (!view) {
    if (!schedule) return null;
    return schedule.open ? { dot: "green", label: "Aberto", aside: closes, number: "", unit: "" } : { dot: "gray", label: "Fechado", aside: "", number: opens?.time ?? "", unit: opens ? `abre ${opens.day}` : "" };
  }
  if (phase === "checking") return { dot: "gray", label: "Atualizando…", aside: "", number: "…", unit: "conferindo a fila" };
  const stale = { dot: "gray", label: "Sem informação recente", aside: view.reason === "expired" ? "última há mais de 2 h" : "", number: "Sem info", unit: whatsapp ? "pergunte pelo WhatsApp" : "pergunte na barbearia" } as const;
  if (phase === "failed") return stale;
  switch (view.state) {
    case "normal":
      return { dot: "green", label: "Aberto", aside: closes, number: String(view.waitMinutes ?? ""), unit: "min de espera" };
    case "full":
      return { dot: "red", label: "Fila cheia", aside: closes, number: String(view.waitMinutes ?? ""), unit: "min de espera" };
    case "empty":
      return { dot: "green", label: "Aberto", aside: closes, number: "0", unit: "min · sem espera agora" };
    case "paused":
      return { dot: "orange", label: "Atendimento pausado", aside: "volta em instantes", number: "Pausa", unit: "sem previsão agora" };
    case "closed":
      return { dot: "gray", label: "Fechado", aside: opens ? (opens.day === "hoje" ? `volta às ${opens.time}` : `volta ${opens.day}`) : "", number: opens?.time ?? "", unit: opens ? `abre ${opens.day}` : "" };
    case "stale":
      return stale;
  }
}

function footnote(view: PublicQueueView | null, phase: Phase): string | null {
  if (!view || phase !== "live") return null;
  if (view.calculated && (view.state === "normal" || view.state === "full" || view.state === "empty")) return "Espera calculada pela fila de agora";
  return view.updatedAt ? `Informado pela barbearia às ${CLOCK.format(new Date(view.updatedAt))}` : null;
}

const reserveLabel = (next: SignSlot) => `Reservar ${next.day === "hoje" ? next.time : next.words.replace(",", "")}`;

/**
 * The live sign of the home page (Figma "letreiro"): is it open, how long is
 * the wait, when is the next free time, in big numbers on the shop's dark
 * color. The queue stays current with useLiveQueue. When the sign leaves the
 * screen, the same two actions stay fixed at the bottom (Figma C1 "acoes-fixas").
 */
export function LiveSign({ initial, schedule, next, whatsapp }: Props) {
  const live = useLiveQueue(initial ?? NO_QUEUE, initial !== null);
  const view = initial ? live.view : null;
  const face = faceOf(view, live.phase, schedule, whatsapp !== null);
  const note = footnote(view, live.phase);
  const sign = useRef<HTMLElement>(null);
  const [pastSign, setPastSign] = useState(false);

  useEffect(() => {
    const element = sign.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setPastSign(!!entry && !entry.isIntersecting && entry.boundingClientRect.bottom < 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  if (!face && !next && !whatsapp) return null;
  const actions = next || whatsapp;

  return (
    <>
      <section ref={sign} aria-label="Fila e horários agora" className="flex flex-col gap-3.5 bg-sign px-4 pt-[18px] pb-4 text-white">
        {face ? (
          <div role="status" className="flex flex-col gap-3.5">
            <p className="flex flex-wrap items-center gap-2">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[face.dot]}`} />
              <span className="text-base font-semibold">{face.label}</span>
              {face.aside ? <span className="text-sm text-sign-muted">{face.aside}</span> : null}
            </p>
            <div className="flex items-end gap-3">
              <p className="flex min-w-0 flex-1 flex-col gap-0.5">
                {face.number ? (
                  <span key={face.number} data-sign-number="" className="font-urbano text-sign-number font-bold">
                    {face.number}
                  </span>
                ) : null}
                {face.unit ? <span className="text-sm text-sign-muted">{face.unit}</span> : null}
              </p>
              {next ? <NextFree closed={face.label === "Fechado"} words={next.words} /> : null}
            </div>
          </div>
        ) : next ? (
          <NextFree closed={false} words={next.words} />
        ) : null}
        {actions ? <Actions next={next} whatsapp={whatsapp} onSign /> : null}
        {note ? <p className="text-sm text-sign-muted">{note}</p> : null}
      </section>
      {actions ? (
        <nav aria-label="Ações" aria-hidden={!pastSign} inert={!pastSign} data-tabbar="" className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ${pastSign ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0"}`}>
          <div className="mx-auto max-w-3xl">
            <Actions next={next} whatsapp={whatsapp} />
          </div>
        </nav>
      ) : null}
    </>
  );
}

function NextFree({ closed, words }: { closed: boolean; words: string }) {
  return (
    <p className="flex shrink-0 flex-col items-end text-right whitespace-nowrap">
      <span className="text-sm text-sign-muted">{closed ? "primeiro horário livre" : "próximo horário livre"}</span>
      <span className="font-urbano text-xl leading-6 font-bold">{words}</span>
    </p>
  );
}

function Actions({ next, whatsapp, onSign = false }: { next: SignSlot | null; whatsapp: string | null; onSign?: boolean }): ReactNode {
  return (
    <div className="flex gap-2">
      {next ? (
        <Link href={next.href} data-press="" className="flex min-h-14 min-w-0 flex-1 items-center justify-center rounded-ui bg-primary px-3 text-base font-semibold text-on-primary active:brightness-[0.82]">
          {reserveLabel(next)}
        </Link>
      ) : null}
      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          data-press=""
          className={`flex min-h-14 shrink-0 items-center justify-center rounded-ui border px-4 text-base ${next ? "" : "flex-1"} ${onSign ? "border-sign-muted font-medium text-white" : "border-foreground font-semibold text-foreground"}`}
        >
          WhatsApp<span className="sr-only"> (abre o WhatsApp)</span>
        </a>
      ) : null}
    </div>
  );
}
