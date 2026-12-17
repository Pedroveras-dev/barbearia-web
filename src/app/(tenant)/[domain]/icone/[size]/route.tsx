import { ImageResponse } from "next/og";

import { getShopBranding } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { isIconSize } from "@/server/pwa/manifest";

/** GET /icone/192|512 — the shop's monogram on its own color (maskable keeps a safe margin). */
export async function GET(request: Request, context: RouteContext<"/[domain]/icone/[size]">) {
  const { domain, size } = await context.params;
  const shop = await getCurrentShop(domain);
  if (!shop || !isIconSize(size)) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const { theme } = await getShopBranding(shop);
  const px = Number(size);
  const maskable = new URL(request.url).searchParams.get("maskable") === "1";
  const image = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: theme.colors.primary, borderRadius: maskable ? 0 : px * 0.18 }}>
        <span style={{ color: theme.colors.onPrimary, fontSize: px * (maskable ? 0.32 : 0.42), fontWeight: 700, letterSpacing: -1 }}>{theme.monogram}</span>
      </div>
    ),
    { width: px, height: px },
  );
  image.headers.set("cache-control", "private, max-age=3600");
  return image;
}
