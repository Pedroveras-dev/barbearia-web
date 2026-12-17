import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, loadProfileValues, ShopHeader, ShopProfileEditor } from "@/features/branding";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Dados da barbearia — Painel" }, host: "", path: "/painel/barbearia" });

const NOTICES: Record<string, string> = { dados: "Textos e contatos salvos. Já aparecem no site.", horario: "Horário salvo. Já vale para o site e para a fila." };

export default function ShopProfilePage({ params, searchParams }: PageProps<"/[domain]/painel/barbearia">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando dados…" className="px-4 py-10" />}>
      <ShopProfile params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ShopProfile({ params, searchParams }: PageProps<"/[domain]/painel/barbearia">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const [{ theme }, values, query] = await Promise.all([getShopBranding(shop), loadProfileValues(shop), searchParams]);
  const notice = typeof query.aviso === "string" ? NOTICES[query.aviso] : undefined;

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <Link href="/painel" className="inline-flex min-h-11 items-center self-start rounded-ui underline underline-offset-4">
            Voltar para o painel
          </Link>
          <h1 className="text-title font-semibold">Dados da barbearia</h1>
          <p className="max-w-prose text-muted">O que aparece no seu site: apresentação, endereço, WhatsApp e horário.</p>
        </div>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        {session.role === "owner" ? (
          <ShopProfileEditor profile={values.profile} hours={values.hours} />
        ) : (
          <Notice>Só o dono altera os dados da barbearia.</Notice>
        )}
      </main>
    </>
  );
}
