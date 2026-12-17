import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";

import { ButtonLink } from "@/components/ui/button";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { DayBoard, loadAgendaPanel } from "@/features/agenda";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { getPanelQueueFor, QueuePanel } from "@/features/queue";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Painel" }, host: "", path: "/painel" });

const NOTICES: Record<string, string> = {
  feito: "Feito.",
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
  const owner = session.role === "owner";

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-title font-semibold">Hoje</h1>
            <p className="text-sm text-muted">
              Conectado como <strong className="text-foreground">{session.username}</strong>
            </p>
          </div>
          <ButtonLink href="/painel/agenda/nova-reserva" size="lg">
            Marcar para um cliente
          </ButtonLink>
        </div>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        <DayBoard bookings={panel.bookings} queues={panel.queues} today={panel.today} />
        {queue ? <QueuePanel initial={queue} /> : null}
        {owner ? (
          <Link href="/painel/agenda" className="inline-flex min-h-14 items-center self-start rounded-ui text-muted underline underline-offset-4">
            Configurações da agenda e da equipe
          </Link>
        ) : null}
      </main>
    </>
  );
}
