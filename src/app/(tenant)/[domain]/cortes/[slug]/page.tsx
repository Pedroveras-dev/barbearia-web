import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";

import { DemoShopLabel, getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { HaircutDetail, loadHaircut } from "@/features/haircuts";
import { getCurrentShop } from "@/features/shops";
import { ButtonLink } from "@/components/ui/button";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { isBookingOpen } from "@/features/booking";
import type { ShopId } from "@/server/db/shop-id";
import { buildMetadata, NOINDEX, shopHost } from "@/server/seo";

type Params = PageProps<"/[domain]/cortes/[slug]">["params"];

// Metadata and page read the same haircut once per request; malformed slugs are not_found without a query.
const haircutFor = cache(loadHaircut);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { domain, slug } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) return { title: "Página não encontrada", robots: NOINDEX };
  const [{ content }, result] = await Promise.all([getShopBranding(shop), haircutFor(shop.id, slug)]);
  // Missing (P-T05: answered 200 inside the stream) or unreadable: never indexable, no canonical.
  if (result.status !== "ok") return { title: `${result.status === "not_found" ? "Corte não encontrado" : "Corte"} — ${shop.name}`, robots: NOINDEX };
  return buildMetadata({
    page: { kind: "shop-haircut", shopName: shop.name, haircutName: result.haircut.name, description: result.haircut.description, demo: content.demo === true },
    host: (await shopHost(domain)) ?? shop.host,
    path: `/cortes/${result.haircut.slug}`,
  });
}

// Shown inside the stream, so a missing haircut answers 200 with this state
// (notFound() after streaming starts would also be 200, per the Next 16 docs).
export default function HaircutPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando corte…" />}>
      <Haircut params={params} />
    </Suspense>
  );
}

async function Haircut({ params }: { params: Params }) {
  const { domain, slug } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const [{ theme, content }, result] = await Promise.all([getShopBranding(shop), haircutFor(shop.id, slug)]);

  return (
    <>
      <ShopHeader back={{ href: "/cortes", label: "Voltar para os cortes" }} name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 sm:py-20">
        {content.demo ? <DemoShopLabel /> : null}
        <HaircutDetail result={result} slug={slug} />
        {result.status === "ok" ? (
          <Suspense fallback={null}>
            <BookingLink shopId={shop.id} />
          </Suspense>
        ) : null}
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}

/** The way on from a haircut, only while the shop takes bookings on-line. The showcase is not a service list, so nothing is preselected. */
async function BookingLink({ shopId }: { shopId: ShopId }) {
  if (!(await isBookingOpen(shopId))) return null;
  return (
    <div>
      <ButtonLink href="/reservar" size="lg">
        Reservar horário
      </ButtonLink>
    </div>
  );
}
