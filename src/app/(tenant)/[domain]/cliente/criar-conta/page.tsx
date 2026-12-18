import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { getShopBranding } from "@/features/branding";
import { CustomerRegisterForm, CustomerAuthCard, getCustomer, returnTo } from "@/features/customer-account";
import { getCurrentShop } from "@/features/shops";
import { buildMetadata } from "@/server/seo";

type Props = PageProps<"/[domain]/cliente/criar-conta">;

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Criar conta" }, host: "", path: "/cliente/criar-conta" });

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
    <CustomerAuthCard shopName={shop.name} monogram={theme.monogram} title="Criar conta">
      <CustomerRegisterForm returnTo={back} />
    </CustomerAuthCard>
  );
}
