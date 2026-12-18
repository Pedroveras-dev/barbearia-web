import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { BookingPicker, BookingWizard, ClientArea, loadBookingPage, parseBookingSearch } from "@/features/booking";
import { getCustomer } from "@/features/customer-account";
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
  // An account is required to book (Jp, 17/12/2026).
  const customer = await getCustomer(shop);
  if (!customer) redirect("/cliente/entrar?volta=/reservar");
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
        {page.status === "choose" ? (
          <>
            <p className="text-muted">
              Reservando como <strong className="text-foreground">{customer.name}</strong>
            </p>
            <BookingWizard page={page} customerName={customer.name} />
            {/* Without JavaScript the steps are pages again (the same rules, one server round trip each). */}
            <noscript>
              <BookingPicker page={page} customerName={customer.name} />
            </noscript>
            {/* The same bookings the barber sees (times and state only), and the customer's own (Jp, 17/12/2026). */}
            <ClientArea />
          </>
        ) : (
          <Notice>A reserva on-line ainda não está disponível nesta barbearia. Fale com a barbearia pelos contatos da página inicial.</Notice>
        )}
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
