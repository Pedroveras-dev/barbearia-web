import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SetPasswordForm } from "@/features/auth";
import { getCurrentShop } from "@/features/shops";

export const metadata: Metadata = { title: "Definir senha — Barbearia Web" };

export default function SetPasswordPage({ params }: PageProps<"/[domain]/definir-senha">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <Suspense fallback={<p className="text-muted">Carregando…</p>}>
        <SetPasswordPanel params={params} />
      </Suspense>
    </main>
  );
}

async function SetPasswordPanel({ params }: Pick<PageProps<"/[domain]/definir-senha">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-muted">{shop.name}</p>
        <h1 className="text-2xl font-semibold">Definir senha</h1>
      </div>
      <SetPasswordForm />
    </>
  );
}
