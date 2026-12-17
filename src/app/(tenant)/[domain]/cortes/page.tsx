import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { DemoShopLabel, getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { catalogHref, HaircutCatalog, loadCatalog, parseCatalogSearch } from "@/features/haircuts";
import { getCurrentShop } from "@/features/shops";
import type { ShopId } from "@/server/db/shop-id";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata, NOINDEX, shopHost } from "@/server/seo";

type Props = PageProps<"/[domain]/cortes">;

// Metadata and page read the same catalog once per request.
const catalogFor = cache((shopId: ShopId, categoria: string | null, invalid: boolean) =>
  loadCatalog(shopId, { categoria, problem: invalid ? "invalid" : null }),
);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) return { title: "Página não encontrada", robots: NOINDEX };
  const requested = parseCatalogSearch(await searchParams);
  const [{ content }, result] = await Promise.all([getShopBranding(shop), catalogFor(shop.id, requested.categoria, requested.problem === "invalid")]);
  // Only a category the shop really publishes becomes part of the canonical URL.
  const category =
    result.status === "ok" && result.problem === null && result.selection.categoria
      ? (result.categories.find((c) => c.slug === result.selection.categoria) ?? null)
      : null;
  return buildMetadata({
    page: { kind: "shop-catalog", shopName: shop.name, categoryLabel: category?.label ?? null, demo: content.demo === true },
    host: (await shopHost(domain)) ?? shop.host,
    path: catalogHref({ categoria: category?.slug ?? null }),
  });
}

export default function CatalogPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando cortes…" />}>
      <Catalog params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Catalog({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const requested = parseCatalogSearch(await searchParams);
  const [{ theme, content }, result] = await Promise.all([getShopBranding(shop), catalogFor(shop.id, requested.categoria, requested.problem === "invalid")]);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-4">
        <BackLink href="/" label="Voltar para o início" />
      </div>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 sm:py-20">
        {content.demo ? <DemoShopLabel /> : null}
        <HaircutCatalog result={result} requested={requested} />
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
