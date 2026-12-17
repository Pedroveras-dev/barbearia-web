import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { Monogram } from "@/components/ui/monogram";
import { BrandLine } from "@/components/ui/brand-line";
import { SetPasswordForm } from "@/features/auth";
import { getShopBranding } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Definir senha" }, host: "", path: "/definir-senha" });

export default function SetPasswordPage({ params }: PageProps<"/[domain]/definir-senha">) {
  return (
    <>
    <div className="mx-auto w-full max-w-3xl px-4 pt-4">
      <BackLink href="/entrar" label="Voltar para entrar" />
    </div>
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
      <Suspense fallback={<LoadingFallback className="" />}>
        <SetPasswordPanel params={params} />
      </Suspense>
    </main>
    </>
  );
}

async function SetPasswordPanel({ params }: Pick<PageProps<"/[domain]/definir-senha">, "params">) {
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
            <h1 className="text-title font-semibold">Definir senha</h1>
          </div>
        </div>
        <SetPasswordForm />
        <p className="text-sm text-muted">
          Já tem senha?{" "}
          <Link href="/entrar" className="inline-flex min-h-11 min-w-11 items-center justify-center text-foreground underline underline-offset-4 hover:no-underline">
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
}
