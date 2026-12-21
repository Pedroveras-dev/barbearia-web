import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { BackLink } from "@/components/ui/back-link";
import { Monogram } from "@/components/ui/monogram";
import { Notice } from "@/components/ui/notice";
import { BrandLine } from "@/components/ui/brand-line";
import { LoginForm, checkRequestSession } from "@/features/auth";
import { getShopBranding } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Entrar" }, host: "", path: "/entrar" });

const NOTICES: Record<string, { tone: "info" | "success"; text: string }> = {
  "sessao-expirada": { tone: "info", text: "Sua sessão terminou ou expirou. Entre novamente." },
  saiu: { tone: "success", text: "Você saiu da sua conta." },
  "senha-definida": { tone: "success", text: "Senha definida. Agora é só entrar." },
};

export default function LoginPage({ params, searchParams }: PageProps<"/[domain]/entrar">) {
  return (
    <>
    <div className="mx-auto w-full max-w-3xl px-4 pt-4">
      <BackLink href="/" label="Voltar para o início" />
    </div>
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
      <Suspense fallback={<LoadingFallback className="" />}>
        <LoginPanel params={params} searchParams={searchParams} />
      </Suspense>
    </main>
    </>
  );
}

async function LoginPanel({ params, searchParams }: Pick<PageProps<"/[domain]/entrar">, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  // Already signed in: the button "Entrar" leads straight on to the panel.
  if ((await checkRequestSession(shop, { touch: false })).status === "valid") redirect("/painel");
  const { theme } = await getShopBranding(shop);
  const { motivo } = await searchParams;
  const notice = typeof motivo === "string" ? NOTICES[motivo] : undefined;

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <BrandLine />
      <div className="flex flex-col gap-7 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <Monogram text={theme.monogram} />
          <div>
            <p className="text-muted">{shop.name}</p>
            <h1 className="text-title font-semibold">Entrar no painel</h1>
          </div>
        </div>
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <LoginForm />
        <p className="text-sm text-muted">
          Recebeu um código da equipe?{" "}
          <Link href="/definir-senha" className="inline-flex min-h-11 min-w-11 items-center justify-center text-foreground underline underline-offset-4 hover:no-underline">
            Definir senha
          </Link>
        </p>
        <p className="text-sm text-muted">Esqueceu a senha? O dono gera um código novo para o barbeiro em Ajustes. Se você é o dono, fale com a equipe da plataforma.</p>
      </div>
    </div>
  );
}
