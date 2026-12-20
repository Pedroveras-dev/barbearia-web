import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { loadMyTolerance, TOLERANCE_CHOICES, ToleranceForm } from "@/features/agenda";
import { LogoutButton, requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Tolerância — Painel" }, host: "", path: "/painel/agenda/tolerancia" });

export default function TolerancePage({ params, searchParams }: PageProps<"/[domain]/painel/agenda/tolerancia">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" className="px-4 py-10" />}>
      <Tolerance params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** Each barber (and the owner) sets how long to wait for a late customer (Jp, 17/12/2026). */
async function Tolerance({ params, searchParams }: PageProps<"/[domain]/painel/agenda/tolerancia">) {
  const { domain } = await params;
  await connection();
  const { shop, session } = await requirePageSession(domain);
  const [branding, current, query] = await Promise.all([getShopBranding(shop), loadMyTolerance(session), searchParams]);

  return (
    <>
      <ShopHeader panel back={{ href: "/painel/agenda", label: "Voltar para os ajustes" }} name={shop.name} monogram={branding.theme.monogram} shopId={shop.id}>
        <LogoutButton />
      </ShopHeader>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
        <div className="flex flex-col gap-2">
          <h1 className="text-title font-semibold">Tolerância de atraso</h1>
          <p className="text-muted">Quanto tempo você espera o cliente depois do horário marcado. Vale só para a sua agenda.</p>
        </div>
        {query.aviso === "tolerancia" ? <Notice tone="success">Tolerância salva: {current === 0 ? "sem espera" : `${current} min`}.</Notice> : null}
        <ToleranceForm current={current} choices={TOLERANCE_CHOICES} />
      </main>
    </>
  );
}
