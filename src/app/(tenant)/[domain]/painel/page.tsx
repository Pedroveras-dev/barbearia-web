import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { CutDone } from "@/components/ui/cut-done";
import { Notice } from "@/components/ui/notice";
import { DayBoard, loadAgendaPanel } from "@/features/agenda";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { getPanelQueueFor, QueuePanel } from "@/features/queue";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Painel" }, host: "", path: "/painel" });

const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "long", day: "numeric", month: "long" });

const NOTICES: Record<string, string> = {
  feito: "Salvo.",
  chegou: "Chegada registrada.",
  iniciado: "Corte iniciado.",
  encerrado: "Corte encerrado.",
  ausente: "Registrado: cliente ausente.",
  cancelado: "Reserva cancelada. O horário foi liberado.",
  tolerancia: "Tolerância salva.",
  atendimento: "Atendimento contado na sua fila.",
  cliente: "Cliente identificado e incluído na sua fila.",
};

/**
 * Everything of the day on the first screen (Jp, 17/12/2026): book for a
 * customer, the queue and today's bookings, and pausing the queue. Shop data,
 * photos and settings are prepared by the team beforehand.
 */
export default function PanelPage({ params, searchParams }: PageProps<"/[domain]/painel">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando painel…" className="px-4 py-10" />}>
      <Panel params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Panel({ params, searchParams }: PageProps<"/[domain]/painel">) {
  const { domain } = await params;
  await connection(); // the request's own clock (Vercel: "unstable value new Date()")
  const { shop, session } = await requirePageSession(domain);
  const now = new Date();
  const [branding, panel, queue, query] = await Promise.all([getShopBranding(shop), loadAgendaPanel(session, now), getPanelQueueFor(session, now), searchParams]);
  const notice = typeof query.aviso === "string" ? NOTICES[query.aviso] : undefined;

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <div className="flex flex-col gap-1">
          <h1 className="text-title font-semibold">Hoje</h1>
          <p className="text-muted first-letter:uppercase">{DAY.format(now)}</p>
          <p className="text-sm text-muted">
            Conectado como <strong className="text-foreground">{session.username}</strong> ({session.role === "owner" ? "Dono" : "Barbeiro"})
          </p>
        </div>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        {query.aviso === "encerrado" ? <CutDone /> : null}
        <DayBoard bookings={panel.bookings} upcoming={panel.upcoming} queues={panel.queues} today={panel.today} />
        {queue ? <QueuePanel initial={queue} /> : null}
      </main>
    </>
  );
}
