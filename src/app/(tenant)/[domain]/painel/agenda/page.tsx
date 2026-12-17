import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonClasses } from "@/components/ui/button";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { AgendaSetup, DayBoard, loadAgendaPanel } from "@/features/agenda";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { loadPixPanel, PixConnection } from "@/features/payments";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Agenda — Painel" }, host: "", path: "/painel/agenda" });

const NOTICES: Record<string, string> = {
  feito: "Feito.",
  atendimento: "Atendimento contado na sua fila.",
  cliente: "Cliente identificado e incluído na sua fila.",
  configuracao: "Regras da reserva salvas.",
  profissional: "Profissional salvo.",
  servico: "Serviço salvo.",
  preco: "Preço salvo.",
  folga: "Folga marcada.",
  "folga-removida": "Folga removida.",
};

export default function PanelAgendaPage({ params, searchParams }: PageProps<"/[domain]/painel/agenda">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando agenda…" className="px-4 py-10" />}>
      <PanelAgenda params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PanelAgenda({ params, searchParams }: PageProps<"/[domain]/painel/agenda">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const now = new Date();
  const [branding, panel, pix, query] = await Promise.all([getShopBranding(shop), loadAgendaPanel(session, now), loadPixPanel(session), searchParams]);
  const notice = typeof query.aviso === "string" ? NOTICES[query.aviso] : undefined;

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <Link href="/painel" className="inline-flex min-h-11 items-center self-start rounded-ui underline underline-offset-4">
            Voltar para o painel
          </Link>
          <h1 className="text-title font-semibold">Agenda e fila</h1>
        </div>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        <div>
          <Link href="/painel/agenda/nova-reserva" className={buttonClasses("primary", "lg")}>
            Marcar para um cliente
          </Link>
        </div>
        {query.pix === "conectado" ? <Notice tone="success">Conta do Mercado Pago conectada.</Notice> : null}
        <DayBoard bookings={panel.bookings} queues={panel.queues} today={panel.today} />
        {pix ? <PixConnection configured={pix.configured} mode={pix.mode} connectedAt={pix.connectedAt?.toISOString() ?? null} accountMode={pix.accountMode} /> : null}
        {panel.setup ? <AgendaSetup setup={panel.setup} today={panel.today} /> : null}
      </main>
    </>
  );
}
