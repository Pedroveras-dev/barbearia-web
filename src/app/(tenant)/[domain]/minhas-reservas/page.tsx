import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ButtonLink } from "@/components/ui/button";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { ClientArea } from "@/features/booking";
import { getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

type Props = PageProps<"/[domain]/minhas-reservas">;

// The list comes from links kept on this device: never indexed, never cached.
export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Minhas reservas" }, host: "", path: "/minhas-reservas" });

export default function MyBookingsPage({ params }: Props) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" />}>
      <MyBookings params={params} />
    </Suspense>
  );
}

async function MyBookings({ params }: Pick<Props, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const { theme } = await getShopBranding(shop);
  return (
    <>
      <ShopHeader back={{ href: "/", label: "Voltar para o início" }} name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <h1 className="text-title font-semibold">Minhas reservas e agenda</h1>
        <ClientArea show="both" emptyMine />
        <ButtonLink href="/reservar" size="lg">
          Reservar horário
        </ButtonLink>
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
