import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { requirePageSession } from "@/features/auth";
import { getShopBranding, ShopHeader } from "@/features/branding";
import { CustomerCodeIssuer } from "@/features/customer-account";
import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Clientes — Painel" }, host: "", path: "/painel/clientes" });

export default function CustomersPage({ params }: PageProps<"/[domain]/painel/clientes">) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando…" className="px-4 py-10" />}>
      <Customers params={params} />
    </Suspense>
  );
}

async function Customers({ params }: Pick<PageProps<"/[domain]/painel/clientes">, "params">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const branding = await getShopBranding(shop);
  return (
    <>
      <ShopHeader back={{ href: "/painel/agenda", label: "Voltar para os ajustes" }} name={shop.name} monogram={branding.theme.monogram} shopId={shop.id} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <h1 className="text-title font-semibold">Senha de cliente esquecida</h1>
        {session.role === "owner" ? (
          <>
            <p className="max-w-prose text-muted">
              Gere um código para o cliente e passe a ele pessoalmente ou por telefone. Com o código, ele cria uma senha nova em “Esqueci a senha”. Confira antes que é mesmo o dono do telefone.
            </p>
            <CustomerCodeIssuer />
          </>
        ) : (
          <Notice>Só o dono da barbearia gera códigos para clientes.</Notice>
        )}
      </main>
    </>
  );
}
