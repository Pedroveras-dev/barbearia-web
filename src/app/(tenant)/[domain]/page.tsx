import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getCurrentShop } from "@/features/shops";

export default function TenantHomePage({ params }: PageProps<"/[domain]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-3 px-4 py-16">
      <Suspense fallback={<p className="text-muted">Carregando…</p>}>
        <TenantHome params={params} />
      </Suspense>
    </main>
  );
}

async function TenantHome({ params }: Pick<PageProps<"/[domain]">, "params">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();

  return (
    <>
      <h1 className="text-3xl font-semibold">{shop.name}</h1>
      <p className="text-muted">Site em construção.</p>
    </>
  );
}
