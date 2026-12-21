import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { AgendaSection, describeSettings, isSettingsSection, loadAgendaPanel, loadMyTolerance, type AgendaPanel, SETTINGS_SECTIONS, SettingsCard, SettingsIndex } from "@/features/agenda";
import { loadStaff, LogoutButton, requirePageSession, StaffManager } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { loadPixPanel, PixConnection } from "@/features/payments";
import type { AuthSession } from "@/server/auth/types";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Ajustes — Painel" }, host: "", path: "/painel/agenda" });

/**
 * Look, logo, photos and shop data are set up by our team to the style the
 * customer chose (Jp, 17/12/2026): the shop's staff gets no upload or
 * submission fields for them. Those pages stay reachable only by address,
 * for the team.
 */
const TEAM_LINKS = [
  ["/painel/divulgar", "Links para divulgar"],
  ["/painel/seguranca", "Verificação em duas etapas"],
] as const;

const NOTICES: Record<string, string> = {
  feito: "Feito.",
  configuracao: "Regras da reserva salvas.",
  profissional: "Profissional salvo.",
  servico: "Serviço salvo.",
  preco: "Preço salvo.",
  folga: "Folga marcada.",
  "folga-removida": "Folga removida.",
};

export default function PanelAgendaPage({ params, searchParams }: PageProps<"/[domain]/painel/agenda">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando ajustes…" className="px-4 py-10" />}>
      <PanelAgenda params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PanelAgenda({ params, searchParams }: PageProps<"/[domain]/painel/agenda">) {
  const { domain } = await params;
  await connection(); // the request's own clock (Vercel: "unstable value new Date()")
  const { shop, session } = await requirePageSession(domain);
  const now = new Date();
  const query = await searchParams;
  const [branding, panel] = await Promise.all([getShopBranding(shop), loadAgendaPanel(session, now)]);
  // Sections belong to the owner (their data only exists for that role); anyone else gets the index.
  const section = panel.setup && isSettingsSection(query.secao) ? query.secao : null;
  const notice = typeof query.aviso === "string" ? NOTICES[query.aviso] : undefined;

  return (
    <>
      <ShopHeader
        panel
        back={section ? { href: "/painel/agenda", label: "Voltar para os ajustes" } : { href: "/painel", label: "Voltar para o painel" }}
        name={shop.name}
        monogram={branding.theme.monogram}
        shopId={shop.id}
      >
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <h1 className="text-title font-semibold">{section ? SETTINGS_SECTIONS[section] : "Ajustes"}</h1>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        {panel.setup && section ? (
          <>
            {section === "equipe" ? <TeamAccess session={session} /> : <AgendaSection section={section} setup={panel.setup} today={panel.today} />}
            {section === "regras" ? <PixSection session={session} connectedNow={query.pix === "conectado"} /> : null}
          </>
        ) : (
          <Index session={session} setup={panel.setup} />
        )}
      </main>
    </>
  );
}

/** Own settings first (everyone), then the shop's (owner), then the links the team shares. */
async function Index({ session, setup }: { session: AuthSession; setup: AgendaPanel["setup"] }) {
  const tolerance = await loadMyTolerance(session);
  const links = TEAM_LINKS.filter(([href]) => session.role === "owner" || href === "/painel/divulgar");
  return (
    <>
      <section aria-labelledby="ajustes-meus" className="flex flex-col gap-3">
        <h2 id="ajustes-meus" className="text-lead font-semibold">
          Da minha agenda
        </h2>
        <SettingsCard href="/painel/agenda/tolerancia" title="Tolerância de atraso" summary={tolerance === 0 ? "Sem espera" : `Espero o cliente por ${tolerance} min`} />
      </section>
      {setup ? <SettingsIndex items={describeSettings(setup)} /> : null}
      <section aria-labelledby="ajustes-outros" className="flex flex-col gap-3">
        <h2 id="ajustes-outros" className="text-lead font-semibold">
          Mais
        </h2>
        {links.map(([href, label]) => (
          <SettingsCard key={href} href={href} title={label} />
        ))}
      </section>
      {setup ? null : <p className="text-sm text-muted">Horários, serviços e preços são alterados pelo dono da barbearia.</p>}
    </>
  );
}

async function TeamAccess({ session }: { session: AuthSession }) {
  const staff = await loadStaff(session);
  return staff ? <StaffManager members={staff} currentUserId={session.userId} /> : null;
}

async function PixSection({ session, connectedNow }: { session: AuthSession; connectedNow: boolean }) {
  const pix = await loadPixPanel(session);
  if (!pix) return null;
  return (
    <>
      {connectedNow ? <Notice tone="success">Conta do Mercado Pago conectada.</Notice> : null}
      <PixConnection configured={pix.configured} mode={pix.mode} connectedAt={pix.connectedAt?.toISOString() ?? null} accountMode={pix.accountMode} />
    </>
  );
}
