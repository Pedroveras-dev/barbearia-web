import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { getShopBranding } from "@/features/branding";
import { CustomerLoginForm, CustomerAuthCard, getCustomer, returnTo } from "@/features/customer-account";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

type Props = PageProps<"/[domain]/cliente/entrar">;

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Entrar como cliente" }, host: "", path: "/cliente/entrar" });

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <Panel params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Panel({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  await connection(); // the session check reads the clock (Vercel: "unstable value new Date()")
  const search = await searchParams;
  const back = returnTo(search.volta);
  // Already signed in: straight on.
  if (await getCustomer(shop)) redirect(back);
  const { theme } = await getShopBranding(shop);
  return (
    <CustomerAuthCard shopName={shop.name} monogram={theme.monogram} title="Entrar como cliente">
      {search.saiu === "1" ? <Notice tone="success">Você saiu da sua conta.</Notice> : null}
      <CustomerLoginForm returnTo={back} />
    </CustomerAuthCard>
  );
}
