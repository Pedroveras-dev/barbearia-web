import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { HaircutDetail, loadHaircut } from "@/features/haircuts";
import { getCurrentShop } from "@/features/shops";

type Params = PageProps<"/[domain]/cortes/[slug]">["params"];

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { domain, slug } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) return { title: "Corte não encontrado" };
  const result = await loadHaircut(shop.id, slug); // malformed slugs are not_found without a query
  const title = result.status === "ok" ? result.haircut.name : result.status === "not_found" ? "Corte não encontrado" : "Corte";
  return { title: `${title} — ${shop.name}` };
}

// Shown inside the stream, so a missing haircut answers 200 with this state
// (notFound() after streaming starts would also be 200, per the Next 16 docs).
export default function HaircutPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-muted">Carregando corte…</p>}>
      <Haircut params={params} />
    </Suspense>
  );
}

async function Haircut({ params }: { params: Params }) {
  const { domain, slug } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const [{ theme }, result] = await Promise.all([getShopBranding(shop), loadHaircut(shop.id, slug)]);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-12 sm:py-20">
        <HaircutDetail result={result} slug={slug} />
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
