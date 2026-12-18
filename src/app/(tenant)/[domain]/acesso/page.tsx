import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { AccessChoice, getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Entrar" }, host: "", path: "/acesso" });

export default function AccessPage({ params }: PageProps<"/[domain]/acesso">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" />}>
      <Access params={params} />
    </Suspense>
  );
}

async function Access({ params }: Pick<PageProps<"/[domain]/acesso">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const { theme } = await getShopBranding(shop);

  return (
    <>
      <ShopHeader back={{ href: "/", label: "Voltar para o início" }} name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 py-10 sm:py-16">
        <h1 className="text-title font-semibold">Como você quer entrar?</h1>
        <AccessChoice />
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
