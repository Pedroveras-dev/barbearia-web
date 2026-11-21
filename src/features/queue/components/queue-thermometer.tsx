"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { hasPassed, estimatedServerNow, type TimeAnchor } from "../deadline";
import { describeUpdate } from "../format";
import type { PublicQueue, PublicQueueView } from "../types";
import { QueueStateIcon } from "./queue-state-icon";

type Snapshot = { view: PublicQueueView; serverNow: string };
/** live: server view still valid · checking: it may have expired, asking the server · failed: expired and the server could not answer. */
type Phase = "live" | "checking" | "failed";

const CHECK_EVERY_MS = 15_000;
const POLL_EVERY_MS = 60_000;
const MAX_TIMEOUT_MS = 2_147_000_000;

const LABEL: Record<PublicQueueView["state"], string> = {
  closed: "Fechado",
  stale: "Desatualizado",
  paused: "Pausa",
  empty: "Sem fila",
  normal: "Fila normal",
  full: "Fila cheia",
};

function detailOf(view: PublicQueueView): string {
  switch (view.state) {
    case "closed":
      return "Fora do horário de funcionamento.";
    case "stale":
      if (view.reason === "never") return "A barbearia ainda não informou a situação da fila.";
      if (view.reason === "expired") return "A última informação tem mais de 2 horas e não vale mais.";
      return "Não há informação válida no momento.";
    case "paused":
      return "Atendimento pausado no momento.";
    case "empty":
      return "Sem espera no momento.";
    case "normal":
    case "full":
      return "Espera informada pela barbearia:";
  }
}

const EDGE: Record<PublicQueueView["state"], string> = {
  closed: "border-l-muted",
  stale: "border-l-muted",
  paused: "border-l-muted",
  empty: "border-l-success",
  normal: "border-l-success",
  full: "border-l-danger",
};

/**
 * Public thermometer. The server decides the state; the page only keeps it
 * honest over time: at `changesAt` the minutes disappear at once and the page
 * asks the server again. Returning to the tab, coming back online or restoring
 * the page also re-checks. Nothing here can renew the shop's report.
 */
export function QueueThermometer({ initial }: { initial: Snapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [phase, setPhase] = useState<Phase>("live");
  const [nowMs, setNowMs] = useState(() => Date.parse(initial.serverNow));
  const anchor = useRef<TimeAnchor | null>(null);
  const current = useRef(initial);
  const inFlight = useRef(false);

  const accept = useCallback((next: Snapshot) => {
    anchor.current = { serverNowMs: Date.parse(next.serverNow), perfAtReceipt: performance.now(), dateAtReceipt: Date.now() };
    current.current = next;
    setSnapshot(next);
    setNowMs(Date.parse(next.serverNow));
    setPhase("live");
  }, []);

  const expired = useCallback(() => {
    const a = anchor.current;
    const changesAt = current.current.view.changesAt;
    return a !== null && hasPassed(changesAt ? Date.parse(changesAt) : null, a, performance.now(), Date.now());
  }, []);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const response = await fetch("/api/fila", { cache: "no-store", headers: { accept: "application/json" } });
      const data = response.ok ? ((await response.json()) as PublicQueue) : null;
      if (data?.status !== "ok") throw new Error("queue unavailable");
      accept({ view: data.view, serverNow: data.serverNow });
    } catch {
      if (expired()) setPhase("failed");
    } finally {
      inFlight.current = false;
    }
  }, [accept, expired]);

  const check = useCallback(() => {
    const a = anchor.current;
    if (a) setNowMs(estimatedServerNow(a, performance.now(), Date.now()));
    if (expired()) {
      setPhase((p) => (p === "failed" ? p : "checking"));
      void refresh();
    }
  }, [expired, refresh]);

  useEffect(() => {
    anchor.current = { serverNowMs: Date.parse(initial.serverNow), perfAtReceipt: performance.now(), dateAtReceipt: Date.now() };
  }, [initial.serverNow]);

  // Exactly at changesAt (timers may be suspended in background tabs; the events below cover that).
  useEffect(() => {
    const a = anchor.current;
    const changesAt = snapshot.view.changesAt;
    if (!a || !changesAt) return;
    const wait = Date.parse(changesAt) - estimatedServerNow(a, performance.now(), Date.now());
    const timer = setTimeout(check, Math.min(Math.max(wait, 0) + 50, MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [snapshot, check]);

  useEffect(() => {
    const wake = () => {
      check();
      if (document.visibilityState === "visible") void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    const tick = setInterval(check, CHECK_EVERY_MS);
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [check, refresh]);

  const view = snapshot.view;
  const live = phase === "live";
  const minutes = live && (view.state === "normal" || view.state === "full") ? view.waitMinutes : undefined;
  const label = live ? LABEL[view.state] : phase === "checking" ? "Atualizando…" : "Desatualizado";
  const detail = live
    ? detailOf(view)
    : phase === "checking"
      ? "Conferindo a situação atual da fila."
      : "A informação anterior expirou e não foi possível consultar a atualização agora. Tente de novo em instantes.";
  const updated = live && view.updatedAt && view.state !== "closed" ? describeUpdate(view.updatedAt, nowMs) : null;

  return (
    <section aria-labelledby="fila-agora" className="flex flex-col gap-4">
      <h2 id="fila-agora" className="text-title font-semibold">
        Fila agora
      </h2>
      <div role="status" className={`flex gap-4 rounded-card border border-l-4 border-border bg-surface p-5 ${live ? EDGE[view.state] : "border-l-muted"}`}>
        <QueueStateIcon state={live ? view.state : phase === "checking" ? "checking" : "stale"} />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-lead font-semibold">{label}</p>
          <p className="text-muted">{detail}</p>
          {minutes !== undefined ? <p className="text-3xl font-semibold tracking-tight">cerca de {minutes} min</p> : null}
          {updated ? (
            <p className="text-sm text-muted">
              {view.state === "stale" ? "Última atualização" : "Informado"} {updated}
            </p>
          ) : null}
        </div>
      </div>
      <p className="max-w-prose text-sm text-muted">
        Informação atualizada pela própria barbearia. Ela vale por até 2 horas e não diminui sozinha.
      </p>
    </section>
  );
}
