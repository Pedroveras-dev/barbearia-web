import type { Metadata } from "next";
import { Suspense } from "react";

import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { loadStaff, LogoutButton, requirePageSession, StaffManager } from "@/features/auth";
import { getShopBranding, getShopLogo, LogoManager, ShopHeader } from "@/features/branding";
import { getPanelQueueFor, QueuePanel } from "@/features/queue";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Painel" }, host: "", path: "/painel" });

export default function PanelPage({ params }: PageProps<"/[domain]/painel">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando painel…" className="px-4 py-10" />}>
      <Panel params={params} />
    </Suspense>
  );
}

async function Panel({ params }: Pick<PageProps<"/[domain]/painel">, "params">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const [staff, branding, queue, logo] = await Promise.all([loadStaff(session), getShopBranding(shop), getPanelQueueFor(session, new Date()), getShopLogo(shop.id)]);
  const role = session.role === "owner" ? "Dono" : "Barbeiro";
  const owner = session.role === "owner";

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-1">
          <h1 className="text-title font-semibold">Painel</h1>
          <p className="text-muted">
            Conectado como <strong className="text-foreground">{session.username}</strong> ({role})
          </p>
        </div>
        {session.role === "owner" && branding.source === "fallback" ? (
          <Notice tone="error">
            A identidade visual configurada tem valores inválidos e foi substituída pela aparência padrão. Peça ajuste à equipe da
            plataforma.
          </Notice>
        ) : null}
        {queue ? <QueuePanel initial={queue} /> : null}
        <section aria-labelledby="agenda" className="flex flex-col gap-4">
          <h2 id="agenda" className="text-title font-semibold">
            Agenda
          </h2>
          <p className="max-w-prose text-muted">Reservas do dia, fila de atendimento e clientes sem reserva{owner ? "; horários, serviços, preços e Pix" : ""}.</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/painel/agenda" size="lg">
              Abrir agenda
            </ButtonLink>
            <ButtonLink href="/painel/agenda/nova-reserva" variant="secondary" size="lg">
              Marcar para um cliente
            </ButtonLink>
          </div>
        </section>
        <section aria-labelledby="divulgar" className="flex flex-col gap-4">
          <h2 id="divulgar" className="text-title font-semibold">
            Divulgar
          </h2>
          <p className="max-w-prose text-muted">Links do site e da reserva para mandar aos clientes e colocar no Instagram.</p>
          <div>
            <ButtonLink href="/painel/divulgar" variant="secondary" size="lg">
              Ver links
            </ButtonLink>
          </div>
        </section>
        {owner ? (
          <section aria-labelledby="dados" className="flex flex-col gap-4">
            <h2 id="dados" className="text-title font-semibold">
              Dados da barbearia
            </h2>
            <p className="max-w-prose text-muted">Apresentação, endereço, WhatsApp e horário de funcionamento que aparecem no site.</p>
            <div>
              <ButtonLink href="/painel/barbearia" variant="secondary" size="lg">
                Editar dados
              </ButtonLink>
            </div>
          </section>
        ) : null}
        {owner ? (
          <section aria-labelledby="seguranca" className="flex flex-col gap-4">
            <h2 id="seguranca" className="text-title font-semibold">
              Segurança
            </h2>
            <p className="max-w-prose text-muted">Verificação em duas etapas: além da senha, um código do celular para entrar no painel.</p>
            <div>
              <ButtonLink href="/painel/seguranca" variant="secondary" size="lg">
                Verificação em duas etapas
              </ButtonLink>
            </div>
          </section>
        ) : null}
        <section aria-labelledby="vitrine" className="flex flex-col gap-4">
          <h2 id="vitrine" className="text-title font-semibold">
            Vitrine
          </h2>
          {owner ? (
            <>
              <p className="max-w-prose text-muted">Cadastre os cortes, envie as fotos e escolha o que aparece no site. Fotos de clientes só aparecem com autorização registrada.</p>
              <div>
                <ButtonLink href="/painel/cortes" size="lg">
                  Gerenciar cortes e fotos
                </ButtonLink>
              </div>
            </>
          ) : (
            <Notice>Somente o dono da barbearia gerencia os cortes e as fotos da vitrine.</Notice>
          )}
        </section>
        {owner ? <LogoManager logo={logo} monogram={branding.theme.monogram} /> : null}
        {staff ? <StaffManager members={staff} currentUserId={session.userId} /> : null}
      </main>
    </>
  );
}
