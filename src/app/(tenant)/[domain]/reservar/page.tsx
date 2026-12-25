import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { BookingPicker, BookingWizard, CustomerGate, loadBookingPage, parseBookingSearch } from "@/features/booking";
import { addressLine, getShopBranding, ShopFooter, ShopHeader, StaffEntry } from "@/features/branding";
import { TextBackLink } from "@/components/ui/text-back-link";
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
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <StaffEntry />
      </ShopHeader>
      {/* Figma C5–C8: main pt 16, pb 48, gap 24; title and the queue in one line ("fila-linha"). */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-4 pb-12">
        <TextBackLink href="/" label="Voltar para o início" />
        <div className="flex flex-col gap-1.5">
          <h1 className="font-urbano text-urbano-title font-bold">Reservar horário</h1>
          {/* The customer sees the queue before booking (Jp, 17/12/2026). */}
          {queue.status === "ok" ? <QueueThermometer compact initial={{ view: queue.view, serverNow: queue.serverNow }} /> : null}
        </div>
        {page.status === "choose" ? (
          <>
            <CustomerGate>
              <BookingWizard page={page} />
            </CustomerGate>
            {/* Without JavaScript the steps are pages again (the same rules, one server round trip each). */}
            <noscript>
              <BookingPicker page={page} />
            </noscript>
          </>
        ) : (
          <Notice>A reserva on-line ainda não está disponível nesta barbearia. Fale com a barbearia pelos contatos da página inicial.</Notice>
        )}
      </main>
      <ShopFooter name={shop.name} line={addressLine(content.address)} />
    </>
  );
}
