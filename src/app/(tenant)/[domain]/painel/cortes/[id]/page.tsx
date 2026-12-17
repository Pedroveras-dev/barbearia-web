import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { HaircutEditor, loadPanelHaircut, loadSlotViews, toPanelHaircutView } from "@/features/haircuts";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Editar corte — Painel" }, host: "", path: "/painel/cortes" });

export default function EditHaircutPage({ params, searchParams }: PageProps<"/[domain]/painel/cortes/[id]">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando corte…" className="px-4 py-10" />}>
      <EditHaircut params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditHaircut({ params, searchParams }: PageProps<"/[domain]/painel/cortes/[id]">) {
  const { domain, id } = await params;
  await connection(); // the request's own clock (Vercel: "unstable value new Date()")
  const { shop, session } = await requirePageSession(domain);
  const [branding, haircut, query] = await Promise.all([getShopBranding(shop), loadPanelHaircut(session, id), searchParams]);
  const photos = haircut ? await loadSlotViews(session, haircut, new Date()) : null;

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:py-14">
        {haircut && photos ? (
          <HaircutEditor haircut={toPanelHaircutView(haircut)} slots={photos.slots} problem={photos.problem} created={query.aviso === "criado"} />
        ) : (
          <div className="flex flex-col gap-4">
            <h1 className="text-title font-semibold">Corte não encontrado</h1>
            <Notice>
              {session.role === "owner" ? "Este corte não existe nesta barbearia. Ele pode ter sido excluído." : "Somente o dono da barbearia gerencia os cortes e as fotos da vitrine."}
            </Notice>
            <BackLink href="/painel/cortes" label="Voltar para os cortes" panel />
          </div>
        )}
      </main>
    </>
  );
}
