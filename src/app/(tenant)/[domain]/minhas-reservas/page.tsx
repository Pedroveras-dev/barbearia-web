import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { Button, ButtonLink } from "@/components/ui/button";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { CancelMyBooking, ClientArea, loadClientArea } from "@/features/booking";
import { getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { getCustomer } from "@/features/customer-account";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

type Props = PageProps<"/[domain]/minhas-reservas">;

// Personal: never indexed, never cached.
export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Minhas reservas" }, host: "", path: "/minhas-reservas" });

export default function MyBookingsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" />}>
      <MyBookings params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MyBookings({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  await connection();
  const now = new Date();
  const customer = await getCustomer(shop, now);
  if (!customer) redirect("/cliente/entrar?volta=/minhas-reservas");
  const [{ theme }, area, search] = await Promise.all([getShopBranding(shop), loadClientArea(shop, [], customer, now), searchParams]);
  return (
    <>
      <ShopHeader back={{ href: "/", label: "Voltar para o início" }} name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <div className="flex flex-col gap-1">
          <h1 className="text-title font-semibold">Minhas reservas</h1>
          <p className="text-muted">Olá, {customer.name}.</p>
        </div>
        {search.cancelada === "1" ? <Notice tone="success">Reserva cancelada. O horário foi liberado.</Notice> : null}
        {area.mine.length === 0 ? <Notice>Você ainda não tem reservas daqui para a frente.</Notice> : null}
        <ul className="flex flex-col gap-3">
          {area.mine.map((b) => (
            <li key={b.id} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold first-letter:uppercase">{b.view.when}</span>
                <span className="text-sm font-medium">{b.view.stateLabel}</span>
              </p>
              <p className="text-muted">
                {b.view.service} com {b.view.barber} · {b.view.price}
              </p>
              {b.ahead !== null ? <p className="text-sm">{b.ahead === 0 ? "Você é o próximo deste profissional." : `${b.ahead} ${b.ahead === 1 ? "atendimento" : "atendimentos"} antes de você.`}</p> : null}
              {b.view.cancellable ? <CancelMyBooking bookingId={b.id} depositNote={b.view.deposit !== null && !b.view.awaitingPayment} /> : null}
            </li>
          ))}
        </ul>
        <ButtonLink href="/reservar" size="lg">
          Reservar horário
        </ButtonLink>
        <ClientArea show="line" />
        <form method="post" action="/cliente/sair">
          {/* Vercel sends an empty POST without Content-Length, which the body limit refuses (411). */}
          <input type="hidden" name="sair" value="1" />
          <Button type="submit" variant="secondary" size="lg">
            Sair da conta
          </Button>
        </form>
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
