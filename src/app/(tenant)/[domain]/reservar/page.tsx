import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { BookingPicker, CustomerGate, loadBookingPage, parseBookingSearch } from "@/features/booking";
import { DemoShopLabel, getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { loadPublicQueue, QueueThermometer } from "@/features/queue";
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
  const now = new Date();
  const [{ theme, content }, page, queue] = await Promise.all([getShopBranding(shop), loadBookingPage(shop, search, now), loadPublicQueue(shop.id, now)]);

  return (
    <>
      <ShopHeader back={{ href: "/", label: "Voltar para o início" }} name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        {content.demo ? <DemoShopLabel /> : null}
        <h1 className="text-title font-semibold">Reservar horário</h1>
        {/* The customer sees the queue before booking (Jp, 17/12/2026). */}
        {queue.status === "ok" ? <QueueThermometer initial={{ view: queue.view, serverNow: queue.serverNow }} /> : null}
        <CustomerGate>
          <BookingPicker page={page} />
        </CustomerGate>
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
