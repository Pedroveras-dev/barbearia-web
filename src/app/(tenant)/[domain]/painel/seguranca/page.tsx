import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { LogoutButton, requirePageSession, SecondFactorManager } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { secondFactorState } from "@/server/auth/second-factor";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Segurança — Painel" }, host: "", path: "/painel/seguranca" });

export default function SecurityPage({ params }: PageProps<"/[domain]/painel/seguranca">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" className="px-4 py-10" />}>
      <Security params={params} />
    </Suspense>
  );
}

async function Security({ params }: Pick<PageProps<"/[domain]/painel/seguranca">, "params">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const [branding, state] = await Promise.all([getShopBranding(shop), session.role === "owner" ? secondFactorState(session) : Promise.resolve(null)]);
  return (
    <>
      <ShopHeader name={shop.name} monogram={branding.theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10">
        <p>
          <Link href="/painel" className="inline-flex min-h-11 items-center underline underline-offset-4">
            ← Voltar ao painel
          </Link>
        </p>
        <h1 className="text-title font-semibold">Verificação em duas etapas</h1>
        {state ? <SecondFactorManager initial={state} /> : <Notice>Só o dono da barbearia usa esta tela.</Notice>}
        <div>
          <LogoutButton />
        </div>
      </main>
    </>
  );
}
