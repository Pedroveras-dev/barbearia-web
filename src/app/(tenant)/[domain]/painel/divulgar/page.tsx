import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonClasses } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-field";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { shopUrl } from "@/features/booking";
import { shareBookingMessage, whatsappLink } from "@/lib/whatsapp";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Divulgar — Painel" }, host: "", path: "/painel/divulgar" });

/** Links the shop posts on Instagram or sends to customers: the site and the booking page. */
export default function SharePage({ params }: PageProps<"/[domain]/painel/divulgar">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando links…" className="px-4 py-10" />}>
      <Share params={params} />
    </Suspense>
  );
}

async function Share({ params }: Pick<PageProps<"/[domain]/painel/divulgar">, "params">) {
  const { domain } = await params;
  const { shop } = await requirePageSession(domain);
  const [{ theme }, site, booking] = await Promise.all([getShopBranding(shop), shopUrl(shop, "/"), shopUrl(shop, "/reservar")]);
  const whatsapp = booking ? whatsappLink(null, shareBookingMessage(shop.name, booking)) : null;

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <Link href="/painel" className="inline-flex min-h-11 items-center self-start rounded-ui underline underline-offset-4">
            Voltar para o painel
          </Link>
          <h1 className="text-title font-semibold">Divulgar</h1>
          <p className="max-w-prose text-muted">Mande estes links aos seus clientes ou coloque no Instagram. Quem abrir vê a fila agora e reserva sozinho.</p>
        </div>
        {!site || !booking ? (
          <Notice tone="error">Não foi possível montar os links neste endereço. Abra o painel pelo endereço da sua barbearia.</Notice>
        ) : (
          <>
            <section aria-labelledby="link-reserva" className="flex flex-col gap-4">
              <h2 id="link-reserva" className="text-lead font-semibold">
                Link para reservar
              </h2>
              <CopyField label="Link da reserva" value={booking} />
              {whatsapp ? (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={`${buttonClasses("primary", "lg")} self-start`}>
                  Enviar pelo WhatsApp
                </a>
              ) : null}
            </section>
            <section aria-labelledby="link-site" className="flex flex-col gap-4">
              <h2 id="link-site" className="text-lead font-semibold">
                Link do site (fila, cortes e reserva)
              </h2>
              <CopyField label="Link do site" value={site} />
            </section>
            <section aria-labelledby="instagram" className="flex flex-col gap-3">
              <h2 id="instagram" className="text-lead font-semibold">
                No Instagram
              </h2>
              <ol className="flex max-w-prose list-decimal flex-col gap-2 pl-5">
                <li>Copie o link do site.</li>
                <li>No Instagram, toque em Editar perfil e depois em Links.</li>
                <li>Cole o link e salve. Ele aparece na bio para todo mundo.</li>
                <li>Nos stories, use a figurinha Link com o link da reserva.</li>
              </ol>
            </section>
          </>
        )}
      </main>
    </>
  );
}
