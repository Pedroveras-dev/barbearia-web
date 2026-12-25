"use client";

import { describeUpdate } from "../format";
import { STATE_EDGE as EDGE, STATE_LABEL as LABEL, stateDetail as detailOf } from "./queue-labels";
import { QueueStateIcon } from "./queue-state-icon";
import { useLiveQueue, type Snapshot } from "./use-live-queue";

/**
 * Public thermometer (see useLiveQueue for how it stays current).
 * `compact` is one line for screens whose task is another (the booking).
 */
export function QueueThermometer({ initial, compact = false }: { initial: Snapshot; compact?: boolean }) {
  const { view, phase, nowMs } = useLiveQueue(initial);
  const live = phase === "live";
  const minutes = live && (view.state === "normal" || view.state === "full") ? view.waitMinutes : undefined;
  const label = live ? LABEL[view.state] : phase === "checking" ? "Atualizando…" : "Desatualizado";
  const detail = live
    ? detailOf(view)
    : phase === "checking"
      ? "Conferindo a situação atual da fila."
      : "A informação anterior expirou e não foi possível consultar a atualização agora. Tente de novo em instantes.";
  const updated = live && view.updatedAt && view.state !== "closed" ? describeUpdate(view.updatedAt, nowMs) : null;

  if (compact) {
    // Figma "fila-linha": the queue in one line on the booking screens; state in words, the dot only repeats it.
    const dot = !live ? "bg-muted" : view.state === "full" ? "bg-danger" : view.state === "normal" || view.state === "empty" ? "bg-success" : "bg-muted";
    return (
      <div role="status" className="flex items-center gap-2 text-sm">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
        <span className="flex-1 text-muted">Fila agora</span>
        <strong className="font-semibold whitespace-nowrap">{minutes !== undefined ? `cerca de ${minutes} min` : label}</strong>
      </div>
    );
  }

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
              {view.state === "stale" ? "Última atualização" : view.calculated ? "Calculado" : "Informado"} {updated}
            </p>
          ) : null}
        </div>
      </div>
      <p className="max-w-prose text-sm text-muted">
        {view.calculated ? "Estimativa pela fila da barbearia neste momento. Ela pode mudar até você chegar." : "Informação atualizada pela própria barbearia. Ela vale por até 2 horas e não diminui sozinha."}
      </p>
    </section>
  );
}
