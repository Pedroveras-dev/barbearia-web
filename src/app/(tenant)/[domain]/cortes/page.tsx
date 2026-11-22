import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { HaircutCatalog, loadCatalog, parseCatalogSearch } from "@/features/haircuts";
import { getCurrentShop } from "@/features/shops";

export async function generateMetadata({ params }: PageProps<"/[domain]/cortes">): Promise<Metadata> {
  const shop = await getCurrentShop((await params).domain);
  return { title: shop ? `Cortes — ${shop.name}` : "Cortes" };
}

export default function CatalogPage({ params, searchParams }: PageProps<"/[domain]/cortes">) {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-muted">Carregando cortes…</p>}>
      <Catalog params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Catalog({ params, searchParams }: Pick<PageProps<"/[domain]/cortes">, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const requested = parseCatalogSearch(await searchParams);
  const [{ theme }, result] = await Promise.all([getShopBranding(shop), loadCatalog(shop.id, requested)]);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-12 sm:py-20">
        <HaircutCatalog result={result} requested={requested} />
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
