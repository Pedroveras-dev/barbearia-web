import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, getShopLogo, loadProfileValues, LogoManager, ShopHeader, ShopProfileEditor } from "@/features/branding";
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
  const [{ theme }, values, logo, query] = await Promise.all([getShopBranding(shop), loadProfileValues(shop), getShopLogo(shop.id), searchParams]);
  const notice = typeof query.aviso === "string" ? NOTICES[query.aviso] : undefined;

  return (
    <>
      <ShopHeader panel back={{ href: "/painel/agenda", label: "Voltar para os ajustes" }} name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:py-14">
        <div className="flex flex-col gap-2">
          <h1 className="text-title font-semibold">Dados da barbearia</h1>
          {/* Team-only page (Jp, 17/12/2026): no link from the panel; our team sets the look the customer chose. */}
          <p className="max-w-prose text-muted">Uso da equipe da plataforma: logo, apresentação, endereço, WhatsApp e horário.</p>
        </div>
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        {session.role === "owner" ? (
          <>
            <LogoManager logo={logo} monogram={theme.monogram} />
            <ShopProfileEditor profile={values.profile} hours={values.hours} />
          </>
        ) : (
          <Notice>Só o dono altera os dados da barbearia.</Notice>
        )}
      </main>
    </>
  );
}
