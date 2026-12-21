import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { Notice } from "@/components/ui/notice";
import { checkRequestSession } from "@/features/auth";
import { DemoShopLabel, getShopBranding, loadShopInfo, ShopFooter, ShopHeader, StaffEntry, ShopInfo } from "@/features/branding";
import { HomeActions, loadServiceMenu, ServiceMenu } from "@/features/booking";
import { CatalogPreviewSection, loadCatalogPreview } from "@/features/haircuts";
import { loadPublicQueue, QueueThermometer } from "@/features/queue";
import { getCurrentShop } from "@/features/shops";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata, NOINDEX, shopHost } from "@/server/seo";
import type { HostShop } from "@/server/tenant/resolve";

export async function generateMetadata({ params }: PageProps<"/[domain]">): Promise<Metadata> {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) return { title: "Página não encontrada", robots: NOINDEX };
  const { content } = await getShopBranding(shop);
  return buildMetadata({
    page: { kind: "shop-home", shopName: shop.name, tagline: content.tagline ?? null, neighborhood: content.neighborhood ?? null, demo: content.demo === true },
    host: (await shopHost(domain)) ?? shop.host,
    path: "/",
  });
}

export default function TenantHomePage({ params }: PageProps<"/[domain]">) {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <TenantHome params={params} />
    </Suspense>
  );
}

async function TenantHome({ params }: Pick<PageProps<"/[domain]">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const now = await requestTime();
  const [{ theme, content }, queue, preview, info, menu] = await Promise.all([
    getShopBranding(shop),
    loadPublicQueue(shop.id, now),
    loadCatalogPreview(shop.id),
    loadShopInfo(shop.id),
    loadServiceMenu(shop),
  ]);
  // The vitrine is "em preparação" only while the shop has no published haircut.
  const vitrinePending = preview.status === "ok" && preview.total === 0;
  const pending = pendingNotice(queue.status === "unconfigured", vitrinePending);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <Suspense fallback={<StaffEntry />}>
          <StaffEntryFor shop={shop} />
        </Suspense>
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-12 px-4 py-8 sm:gap-16 sm:py-16">
        <section aria-labelledby="nome-barbearia" className="flex flex-col gap-4">
          {content.demo ? <DemoShopLabel /> : null}
          <h1 id="nome-barbearia" className="text-display font-semibold sm:text-6xl">
            {shop.name}
          </h1>
          {content.tagline ? <p className="max-w-prose text-lead">{content.tagline}</p> : null}
          {content.neighborhood ? <p className="text-muted">{content.neighborhood}</p> : null}
        </section>

        {queue.status === "ok" ? <QueueThermometer initial={{ view: queue.view, serverNow: queue.serverNow }} /> : null}
        <Suspense fallback={null}>
          <HomeActions shopId={shop.id} shopName={shop.name} whatsapp={content.whatsapp ?? null} />
        </Suspense>

        {queue.status === "unavailable" ? <Notice tone="error">Não foi possível consultar a fila agora. Tente de novo em instantes.</Notice> : null}

        <ServiceMenu barbers={menu} />

        <CatalogPreviewSection preview={preview} />

        {content.about ? (
          <section aria-labelledby="sobre" className="flex flex-col gap-3">
            <h2 id="sobre" className="text-title font-semibold">
              Sobre a barbearia
            </h2>
            <p className="max-w-prose text-lead text-muted">{content.about}</p>
          </section>
        ) : null}

        <ShopInfo info={info} now={now} />

        {pending ? <Notice>{pending}</Notice> : null}
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}

/** Only the header button depends on the session; a failed check shows the visitor's button, never an error. */
async function StaffEntryFor({ shop }: { shop: HostShop }) {
  const signedIn = await checkRequestSession(shop, { touch: false }).then((check) => check.status === "valid", () => false);
  return <StaffEntry signedIn={signedIn} />;
}

function pendingNotice(queuePending: boolean, vitrinePending: boolean): string | null {
  if (queuePending && vitrinePending) return "A vitrine de cortes e a situação da fila ainda estão em preparação e aparecerão aqui.";
  if (queuePending) return "A situação da fila ainda está em preparação e aparecerá aqui.";
  if (vitrinePending) return "A vitrine de cortes ainda está em preparação e aparecerá aqui.";
  return null;
}

/**
 * The server clock for this request. `connection()` first tells Next.js this
 * render belongs to a request, so the time is never read while prerendering
 * (seen under load on 09/12: "unstable value `new Date()` while prerendering").
 */
async function requestTime(): Promise<Date> {
  await connection();
  return new Date();
}
