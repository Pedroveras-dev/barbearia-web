import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { BrandLine } from "@/components/ui/brand-line";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Monogram } from "@/components/ui/monogram";
import { LoginCodeForm } from "@/features/auth";
import { getShopBranding } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Código de acesso" }, host: "", path: "/entrar/codigo" });

export default function LoginCodePage({ params }: PageProps<"/[domain]/entrar/codigo">) {
  return (
    <>
    <div className="mx-auto w-full max-w-3xl px-4 pt-4">
      <BackLink href="/entrar" label="Voltar e entrar de novo" />
    </div>
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
      <Suspense fallback={<LoadingFallback className="" />}>
        <CodePanel params={params} />
      </Suspense>
    </main>
    </>
  );
}

async function CodePanel({ params }: Pick<PageProps<"/[domain]/entrar/codigo">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const { theme } = await getShopBranding(shop);
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <BrandLine />
      <div className="flex flex-col gap-7 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <Monogram text={theme.monogram} />
          <div>
            <p className="text-muted">{shop.name}</p>
            <h1 className="text-title font-semibold">Código de acesso</h1>
          </div>
        </div>
        <p className="max-w-prose text-muted">Senha conferida. Falta o código do aplicativo autenticador do seu celular.</p>
        <LoginCodeForm />
        <p className="text-sm text-muted">
        </p>
      </div>
    </div>
  );
}
