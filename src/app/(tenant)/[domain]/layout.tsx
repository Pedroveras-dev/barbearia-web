import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getShopBranding, ThemeScope } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";

/** Every shop page shares one structure; only the resolved theme differs per shop_id. */
export default function TenantLayout({ children, params }: LayoutProps<"/[domain]">) {
  return (
    <Suspense fallback={<div className="flex min-h-full flex-1 flex-col" />}>
      <ThemedShop params={params}>{children}</ThemedShop>
    </Suspense>
  );
}

async function ThemedShop({ params, children }: Pick<LayoutProps<"/[domain]">, "params" | "children">) {
  const { domain } = await params;
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const { theme } = await getShopBranding(shop);
  return <ThemeScope theme={theme}>{children}</ThemeScope>;
}
