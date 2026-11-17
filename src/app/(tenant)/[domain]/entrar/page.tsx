import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoginForm } from "@/features/auth";
import { getCurrentShop } from "@/features/shops";

export const metadata: Metadata = { title: "Entrar — Barbearia Web" };

const NOTICES: Record<string, string> = {
  "sessao-expirada": "Sua sessão terminou ou expirou. Entre novamente.",
  saiu: "Você saiu da sua conta.",
  "senha-definida": "Senha definida. Agora é só entrar.",
};

export default function LoginPage({ params, searchParams }: PageProps<"/[domain]/entrar">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <Suspense fallback={<p className="text-muted">Carregando…</p>}>
        <LoginPanel params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginPanel({ params, searchParams }: Pick<PageProps<"/[domain]/entrar">, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const { motivo } = await searchParams;
  const notice = typeof motivo === "string" ? NOTICES[motivo] : undefined;

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-muted">{shop.name}</p>
        <h1 className="text-2xl font-semibold">Entrar no painel</h1>
      </div>
      {notice ? (
        <p role="status" className="rounded-md border border-muted p-3">
          ℹ {notice}
        </p>
      ) : null}
      <LoginForm />
      <p className="text-sm text-muted">
        Recebeu um código da equipe?{" "}
        <Link href="/definir-senha" className="underline">
          Definir senha
        </Link>
      </p>
    </>
  );
}
