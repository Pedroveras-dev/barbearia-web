import type { Metadata } from "next";
import { Suspense } from "react";

import { Notice } from "@/components/ui/notice";
import { loadStaff, LogoutButton, requirePageSession, StaffManager } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { getPanelQueueFor, QueuePanel } from "@/features/queue";

export const metadata: Metadata = { title: "Painel — Barbearia Web" };

export default function PanelPage({ params }: PageProps<"/[domain]/painel">) {
  return (
    <Suspense fallback={<p className="px-4 py-10 text-muted">Carregando painel…</p>}>
      <Panel params={params} />
    </Suspense>
  );
}

async function Panel({ params }: Pick<PageProps<"/[domain]/painel">, "params">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const [staff, branding, queue] = await Promise.all([loadStaff(session), getShopBranding(shop), getPanelQueueFor(session, new Date())]);
  const role = session.role === "owner" ? "Dono" : "Barbeiro";

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram}>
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
        <Notice>A gestão dos cortes chega nas próximas entregas.</Notice>
        {staff ? <StaffManager members={staff} currentUserId={session.userId} /> : null}
      </main>
    </>
  );
}
