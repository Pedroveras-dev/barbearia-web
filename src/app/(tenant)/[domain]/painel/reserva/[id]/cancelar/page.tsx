import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { CancelChoice, loadAgendaPanel } from "@/features/agenda";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Cancelar corte — Painel" }, host: "", path: "/painel" });

export default function CancelPage({ params }: PageProps<"/[domain]/painel/reserva/[id]/cancelar">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" className="px-4 py-10" />}>
      <Cancel params={params} />
    </Suspense>
  );
}

/**
 * The question screen of "Cancelar corte". The booking comes from the
 * session's own panel (a barber sees only theirs; the shop from the Host and
 * the session), so an id from another shop or barber is simply not found.
 */
async function Cancel({ params }: Pick<PageProps<"/[domain]/painel/reserva/[id]/cancelar">, "params">) {
  const { domain, id } = await params;
  await connection();
  const { shop, session } = await requirePageSession(domain);
  const [branding, panel] = await Promise.all([getShopBranding(shop), loadAgendaPanel(session, new Date())]);
  const booking = [...panel.bookings, ...panel.upcoming.flatMap((d) => d.bookings)].find((b) => b.id === id);
  if (!booking) notFound();

  return (
    <>
      <ShopHeader back={{ href: "/painel", label: "Voltar para o painel" }} name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <div className="flex flex-col gap-1">
          <h1 className="text-title font-semibold">Cancelar corte</h1>
          <p className="text-muted">
            {booking.time} · {booking.customer} · {booking.service}
          </p>
        </div>
        <p className="font-medium">O que aconteceu?</p>
        <CancelChoice booking={booking} />
      </main>
    </>
  );
}
