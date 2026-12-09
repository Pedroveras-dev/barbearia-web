import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { HaircutAdminList, loadPanelCatalog, parseListNotice } from "@/features/haircuts";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Cortes — Painel" }, host: "", path: "/painel/cortes" });

export default function PanelHaircutsPage({ params, searchParams }: PageProps<"/[domain]/painel/cortes">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando cortes…" className="px-4 py-10" />}>
      <PanelHaircuts params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PanelHaircuts({ params, searchParams }: PageProps<"/[domain]/painel/cortes">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const [branding, haircuts, query] = await Promise.all([getShopBranding(shop), loadPanelCatalog(session), searchParams]);

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <Link href="/painel" className="inline-flex min-h-11 items-center self-start rounded-ui underline underline-offset-4">
            Voltar para o painel
          </Link>
          <h1 className="text-title font-semibold">Cortes da vitrine</h1>
        </div>
        {haircuts ? <HaircutAdminList haircuts={haircuts} notice={parseListNotice(query.aviso)} /> : <OwnerOnly />}
      </main>
    </>
  );
}

function OwnerOnly() {
  return <Notice>Somente o dono da barbearia gerencia os cortes e as fotos da vitrine. Peça ao dono para incluir ou alterar um corte.</Notice>;
}
