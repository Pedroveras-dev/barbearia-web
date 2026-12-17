import type { Metadata } from "next";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { HaircutForm } from "@/features/haircuts";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Novo corte — Painel" }, host: "", path: "/painel/cortes/novo" });

export default function NewHaircutPage({ params }: PageProps<"/[domain]/painel/cortes/novo">) {
  return (
    <Suspense fallback={<LoadingFallback className="px-4 py-10" />}>
      <NewHaircut params={params} />
    </Suspense>
  );
}

async function NewHaircut({ params }: Pick<PageProps<"/[domain]/painel/cortes/novo">, "params">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const branding = await getShopBranding(shop);

  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <BackLink href="/painel/cortes" label="Voltar para os cortes" panel />
          <h1 className="text-title font-semibold">Novo corte</h1>
          <p className="max-w-prose text-muted">O corte começa como rascunho. Depois de criar, você envia as fotos e decide quando publicar.</p>
        </div>
        {session.role === "owner" ? <HaircutForm /> : <Notice>Somente o dono da barbearia cria cortes na vitrine.</Notice>}
      </main>
    </>
  );
}
