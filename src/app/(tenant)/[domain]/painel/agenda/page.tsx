import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { AgendaSetup, loadAgendaPanel, loadMyTolerance } from "@/features/agenda";
import { loadStaff, LogoutButton, requirePageSession, StaffManager } from "@/features/auth";
import { getShopBranding, getShopLogo, LogoManager, ShopHeader } from "@/features/branding";
import { loadPixPanel, PixConnection } from "@/features/payments";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Configurações — Painel" }, host: "", path: "/painel/agenda" });

/** Prepared by the team before handing over the shop (Jp, 17/12); kept one click away from the first screen. */
const TEAM_LINKS = [
  ["/painel/barbearia", "Dados da barbearia"],
  ["/painel/cortes", "Cortes e fotos"],
  ["/painel/divulgar", "Links para divulgar"],
  ["/painel/seguranca", "Verificação em duas etapas"],
] as const;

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
  await connection(); // the request's own clock (Vercel: "unstable value new Date()")
  const { shop, session } = await requirePageSession(domain);
  const now = new Date();
  const [branding, panel, pix, staff, logo, tolerance, query] = await Promise.all([
    getShopBranding(shop),
    loadAgendaPanel(session, now),
    loadPixPanel(session),
    loadStaff(session),
    getShopLogo(shop.id),
    loadMyTolerance(session),
    searchParams,
  ]);
  const notice = typeof query.aviso === "string" ? NOTICES[query.aviso] : undefined;

  return (
    <>
      <ShopHeader back={{ href: "/painel", label: "Voltar para o painel" }} name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <h1 className="text-title font-semibold">Configurações</h1>
        </div>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        <Link href="/painel/agenda/tolerancia" className="flex min-h-14 items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3">
          <span className="flex flex-col">
            <span className="font-semibold">Tolerância de atraso</span>
            <span className="text-sm text-muted">Hoje: {tolerance === 0 ? "sem espera" : `${tolerance} min`}</span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
        {query.pix === "conectado" ? <Notice tone="success">Conta do Mercado Pago conectada.</Notice> : null}
        {pix ? <PixConnection configured={pix.configured} mode={pix.mode} connectedAt={pix.connectedAt?.toISOString() ?? null} accountMode={pix.accountMode} /> : null}
        {panel.setup ? <AgendaSetup setup={panel.setup} today={panel.today} /> : <Notice>Só o dono altera as configurações.</Notice>}
        {staff ? <StaffManager members={staff} currentUserId={session.userId} /> : null}
        {session.role === "owner" ? (
          <>
            <LogoManager logo={logo} monogram={branding.theme.monogram} />
            <nav aria-label="Outros ajustes" className="flex flex-col gap-2">
              <h2 className="text-title font-semibold">Outros ajustes</h2>
              {TEAM_LINKS.map(([href, label]) => (
                <Link key={href} href={href} className="inline-flex min-h-14 items-center self-start rounded-ui underline underline-offset-4">
                  {label}
                </Link>
              ))}
            </nav>
          </>
        ) : null}
      </main>
    </>
  );
}
