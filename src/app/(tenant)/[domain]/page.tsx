import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Notice } from "@/components/ui/notice";
import { getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
import { CatalogPreviewSection, loadCatalogPreview } from "@/features/haircuts";
import { loadPublicQueue, QueueThermometer } from "@/features/queue";
import { getCurrentShop } from "@/features/shops";

export default function TenantHomePage({ params }: PageProps<"/[domain]">) {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-muted">Carregando…</p>}>
      <TenantHome params={params} />
    </Suspense>
  );
}

async function TenantHome({ params }: Pick<PageProps<"/[domain]">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const [{ theme, content }, queue, preview] = await Promise.all([
    getShopBranding(shop),
    loadPublicQueue(shop.id, new Date()),
    loadCatalogPreview(shop.id),
  ]);
  // The vitrine is "em preparação" only while the shop has no published haircut.
  const vitrinePending = preview.status === "ok" && preview.total === 0;
  const pending = pendingNotice(queue.status === "unconfigured", vitrinePending);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-14 px-4 py-14 sm:gap-20 sm:py-24">
        <section aria-labelledby="nome-barbearia" className="flex flex-col gap-4">
          <h1 id="nome-barbearia" className="text-display font-semibold sm:text-6xl">
            {shop.name}
          </h1>
          {content.tagline ? <p className="max-w-prose text-lead">{content.tagline}</p> : null}
          {content.neighborhood ? <p className="text-muted">{content.neighborhood}</p> : null}
        </section>

        {queue.status === "ok" ? <QueueThermometer initial={{ view: queue.view, serverNow: queue.serverNow }} /> : null}
        {queue.status === "unavailable" ? <Notice tone="error">Não foi possível consultar a fila agora. Tente de novo em instantes.</Notice> : null}

        <CatalogPreviewSection preview={preview} />

        {content.about ? (
          <section aria-labelledby="sobre" className="flex flex-col gap-3">
            <h2 id="sobre" className="text-title font-semibold">
              Sobre a barbearia
            </h2>
            <p className="max-w-prose text-lead text-muted">{content.about}</p>
          </section>
        ) : null}

        {pending ? <Notice>{pending}</Notice> : null}
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}

function pendingNotice(queuePending: boolean, vitrinePending: boolean): string | null {
  if (queuePending && vitrinePending) return "A vitrine de cortes e a situação da fila ainda estão em preparação e aparecerão aqui.";
  if (queuePending) return "A situação da fila ainda está em preparação e aparecerá aqui.";
  if (vitrinePending) return "A vitrine de cortes ainda está em preparação e aparecerá aqui.";
  return null;
}
