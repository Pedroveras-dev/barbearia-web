import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { getShopBranding, ShopFooter, ShopHeader } from "@/features/branding";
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
  const { theme, content } = await getShopBranding(shop);

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 py-10 sm:py-16">
        <section aria-labelledby="nome-barbearia" className="flex flex-col gap-5 border-l-4 border-primary pl-4 sm:pl-6">
          <div className="flex flex-col gap-3">
            {content.neighborhood ? <p className="text-muted">{content.neighborhood}</p> : null}
            <h1 id="nome-barbearia" className="text-display font-bold sm:text-6xl">
              {shop.name}
            </h1>
            {content.tagline ? <p className="max-w-prose text-lead">{content.tagline}</p> : null}
          </div>
        </section>

        {content.about ? (
          <Card labelledBy="sobre">
            <h2 id="sobre" className="mb-2 text-title font-semibold">
              Sobre a barbearia
            </h2>
            <p className="max-w-prose text-lead text-muted">{content.about}</p>
          </Card>
        ) : null}

        <Notice>A vitrine de cortes e a situação da fila ainda estão em preparação e aparecerão aqui.</Notice>
      </main>
      <ShopFooter name={shop.name} />
    </>
  );
}
