import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { BookingPicker, loadBookingPage, parseBookingSearch } from "@/features/booking";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Nova reserva — Painel" }, host: "", path: "/painel/agenda/nova-reserva" });

/** The shop books for a customer (phone, counter, Instagram DM); owner: any barber, barber: their own agenda. */
export default function StaffBookingPage({ params, searchParams }: PageProps<"/[domain]/painel/agenda/nova-reserva">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando horários…" className="px-4 py-10" />}>
      <StaffBooking params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function StaffBooking({ params, searchParams }: PageProps<"/[domain]/painel/agenda/nova-reserva">) {
  const { domain } = await params;
  await connection(); // the request's own clock (Vercel: "unstable value new Date()")
  const { shop, session } = await requirePageSession(domain);
  const [{ theme }, page] = await Promise.all([
    getShopBranding(shop),
    loadBookingPage(shop, parseBookingSearch(await searchParams), new Date(), { userId: session.userId, role: session.role === "owner" ? "owner" : "barber" }),
  ]);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <BackLink href="/painel" label="Voltar para o painel" panel />
          <h1 className="text-title font-semibold">Nova reserva</h1>
          <p className="max-w-prose text-muted">Para o cliente que pediu por telefone, no balcão ou pelo Instagram. Sem sinal: o pagamento é feito no dia.</p>
        </div>
        <BookingPicker page={page} staff />
      </main>
    </>
  );
}
