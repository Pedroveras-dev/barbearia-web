"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Notice } from "@/components/ui/notice";

import type { ClientArea as Area, LineRow } from "../server/client-area";
import { forgetTokens, MY_BOOKINGS_CHANGED, readMyTokens } from "./my-bookings-store";

const STATE: Record<LineRow["state"], string> = { booked: "Reservado", arrived: "Chegou", in_service: "Em atendimento" };
type Load = { status: "loading" } | { status: "ok"; area: Area } | { status: "error" };

/**
 * "Fila de hoje" and "Minhas reservas" for a customer without login (Jp,
 * 17/12/2026): the same bookings the barber sees, without names or phones,
 * the customer's own marked "Você"; refreshed every 30 s while visible.
 */
export function ClientArea({ show = "both", emptyMine = false }: { show?: "both" | "mine"; emptyMine?: boolean }) {
  const [load, setLoad] = useState<Load>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/cliente", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reservas: readMyTokens() }), cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const area = (await res.json()) as Area;
      forgetTokens(area.missing);
      setLoad({ status: "ok", area });
    } catch {
      setLoad((prev) => (prev.status === "ok" ? prev : { status: "error" }));
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(refresh, 0);
    const timer = window.setInterval(() => document.visibilityState === "visible" && refresh(), 30_000);
    const again = () => refresh();
    window.addEventListener(MY_BOOKINGS_CHANGED, again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener(MY_BOOKINGS_CHANGED, again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [refresh]);

  const area = load.status === "ok" ? load.area : null;
  return (
    <div className="flex flex-col gap-10">
      {area && area.mine.length > 0 ? (
        <section aria-labelledby="minhas-reservas" className="flex flex-col gap-4">
          <h2 id="minhas-reservas" className="text-title font-semibold">
            Minhas reservas
          </h2>
          <ul className="flex flex-col gap-3">
            {area.mine.map((b) => (
              <li key={b.token} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
                <p className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold first-letter:uppercase">{b.view.when}</span>
                  <span className="text-sm font-medium">{b.view.stateLabel}</span>
                </p>
                <p className="text-muted">
                  {b.view.service} com {b.view.barber} · {b.view.price}
                </p>
                {b.ahead !== null ? <p className="text-sm">{b.ahead === 0 ? "Você é o próximo deste profissional." : `${b.ahead} ${b.ahead === 1 ? "atendimento" : "atendimentos"} antes de você.`}</p> : null}
                <Link href={`/reserva/${b.token}`} className="inline-flex min-h-11 items-center self-start font-semibold underline underline-offset-4">
                  {b.view.cancellable ? "Ver ou cancelar" : "Ver reserva"}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {emptyMine && area && area.mine.length === 0 ? <Notice>Nenhuma reserva guardada neste aparelho. As reservas feitas daqui em diante aparecem aqui sozinhas; uma reserva feita em outro aparelho aparece depois que você abre o link dela.</Notice> : null}

      {show === "both" ? (
        <section aria-labelledby="fila-hoje" className="flex flex-col gap-4">
          <h2 id="fila-hoje" className="text-title font-semibold">
            Próximos horários
          </h2>
          <div aria-live="polite">
            {load.status === "loading" ? <p className="text-muted">Carregando os horários…</p> : null}
            {load.status === "error" || (area && !area.line) ? <Notice tone="error">Não foi possível consultar os horários agora. Tente de novo em instantes.</Notice> : null}
          </div>
          {area?.line ? (
            <>
              {area.line.rows.length === 0 ? <p className="text-muted">Nenhum horário reservado nos próximos dias.</p> : null}
              <ol hidden={area.line.rows.length === 0} className="flex flex-col divide-y divide-border rounded-card border border-border">
                {area.line.rows.map((row, i) => (
                  <li key={`${row.time}-${row.barber}-${i}`} className={`flex min-h-12 items-center justify-between gap-3 px-4 py-2 ${row.mine ? "bg-surface font-semibold" : ""}`}>
                    <span className="tabular-nums first-letter:uppercase">
                      {row.day}, {row.time}
                    </span>
                    <span className="flex-1 text-muted">{row.barber}</span>
                    <span>{row.mine ? `Você · ${STATE[row.state]}` : STATE[row.state]}</span>
                  </li>
                ))}
              </ol>
              {area.line.walkIns > 0 ? <p className="text-sm text-muted">{area.line.walkIns === 1 ? "1 pessoa sem reserva aguardando." : `${area.line.walkIns} pessoas sem reserva aguardando.`}</p> : null}
              <p className="text-sm text-muted">Só horários e situação; nomes e telefones não aparecem.</p>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
