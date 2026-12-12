import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { InstallPrompt } from "@/components/pwa/install-prompt";
import { getShopBranding, ThemeScope } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";

// Installable app per shop (manifest, icons and service worker answered on the shop host).
export const metadata: Metadata = { manifest: "/manifest.webmanifest", appleWebApp: { capable: true, statusBarStyle: "default" }, icons: { apple: "/icone/192" } };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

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
  return (
    <ThemeScope theme={theme}>
      {children}
      <InstallPrompt />
    </ThemeScope>
  );
}
