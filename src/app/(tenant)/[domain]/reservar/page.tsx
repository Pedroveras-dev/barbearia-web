import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { BookingPicker, loadBookingPage, parseBookingSearch } from "@/features/booking";
import { DemoShopLabel, getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

type Props = PageProps<"/[domain]/reservar">;

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Reservar horário" }, host: "", path: "/reservar" });

export default function BookingPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando horários…" />}>
      <Booking params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Booking({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  // The request's own clock: connection() marks the render as request-time first (seen on Vercel:
  // "unstable value new Date() while prerendering" when the clock was read before the search params).
  await connection();
  const search = parseBookingSearch(await searchParams);
  const [{ theme, content }, page] = await Promise.all([getShopBranding(shop), loadBookingPage(shop, search, new Date())]);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-4">
        <BackLink href="/" label="Voltar para o início" />
      </div>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-12 sm:py-16">
        {content.demo ? <DemoShopLabel /> : null}
        <h1 className="text-title font-semibold">Reservar horário</h1>
        <BookingPicker page={page} />
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
