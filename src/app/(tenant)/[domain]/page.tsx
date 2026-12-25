import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { checkRequestSession } from "@/features/auth";
import { getShopBranding, loadShopInfo, ShopFooter, ShopInfo, ShopOpening, StaffEntry } from "@/features/branding";
import { loadHomeOffer, PriceTable } from "@/features/booking";
import { CatalogPreviewSection, loadCatalogPreview } from "@/features/haircuts";
import { LiveSign, loadPublicQueue } from "@/features/queue";
import { getCurrentShop } from "@/features/shops";
import { getSiteEnv } from "@/lib/site-env";
import { walkInMessage, whatsappLink } from "@/lib/whatsapp";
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

/**
 * Home page as drawn in the Figma prototype (C1 "Início"): opening photo,
 * live sign (queue, next free time, Reservar/WhatsApp), then tagline, price
 * table, "Cortes da casa", about, address/contact/hours and the footer.
 */
async function TenantHome({ params }: Pick<PageProps<"/[domain]">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const now = await requestTime();
  const [{ theme, content }, queue, preview, info, offer] = await Promise.all([
    getShopBranding(shop),
    loadPublicQueue(shop.id, now),
    loadCatalogPreview(shop.id, 4),
    loadShopInfo(shop.id, now),
    loadHomeOffer(shop.id, now),
  ]);
  // The vitrine is "em preparação" only while the shop has no published haircut.
  const vitrinePending = preview.status === "ok" && preview.total === 0;
  const pending = pendingNotice(queue.status === "unconfigured", vitrinePending);
  const chat = content.whatsapp ? whatsappLink(content.whatsapp, walkInMessage(shop.name)) : null;

  return (
    <>
      <ShopOpening shopId={shop.id} name={shop.name} monogram={theme.monogram} neighborhood={content.neighborhood} art={content.demoArt}>
        <Suspense fallback={<StaffEntry onPhoto />}>
          <StaffEntryFor shop={shop} />
        </Suspense>
      </ShopOpening>
      <div className="mx-auto w-full max-w-3xl">
        <LiveSign initial={queue.status === "ok" ? { view: queue.view, serverNow: queue.serverNow } : null} schedule={info?.schedule ?? null} next={offer.next} whatsapp={chat} />
      </div>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-14 px-4 pt-7 pb-12">
        {queue.status === "unavailable" ? <Notice tone="error">Não foi possível consultar a fila agora. Tente de novo em instantes.</Notice> : null}
        {content.tagline ? <p className="text-lead-figma">{content.tagline}</p> : null}
        <PriceTable rows={offer.prices} />
        <CatalogPreviewSection preview={preview} />
        {content.about ? (
          <section aria-labelledby="sobre" className="flex flex-col gap-3">
            <h2 id="sobre" className="font-urbano text-urbano-title font-bold">
              Sobre a barbearia
            </h2>
            <p className="text-lead-figma">{content.about}</p>
          </section>
        ) : null}
        <ShopInfo info={info} now={now} />
        {pending ? <Notice>{pending}</Notice> : null}
      </main>
      <ShopFooter name={shop.name} line={`Site feito com ${getSiteEnv().platformName}`} />
    </>
  );
}

/** Only the header button depends on the session; a failed check shows the visitor's button, never an error. */
async function StaffEntryFor({ shop }: { shop: HostShop }) {
  const signedIn = await checkRequestSession(shop, { touch: false }).then((check) => check.status === "valid", () => false);
  return <StaffEntry signedIn={signedIn} onPhoto />;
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
