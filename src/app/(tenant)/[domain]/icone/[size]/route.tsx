import { ImageResponse } from "next/og";

import { RAZOR } from "@/components/ui/razor-mark";
import { getShopBranding } from "@/features/branding";
import { getCurrentShop } from "@/features/shops";
import { isIconSize } from "@/server/pwa/manifest";

/** GET /icone/192|512 — the razor mark on the shop's own color (maskable keeps a safe margin). */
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
        <svg width={px * (maskable ? 0.52 : 0.7)} height={px * (maskable ? 0.52 : 0.7)} viewBox="0 0 64 64">
          <g transform={RAZOR.offset}>
            <path d={RAZOR.handle} fill={theme.colors.onPrimary} />
            <path d={RAZOR.blade} fill={theme.colors.onPrimary} />
            <path d={RAZOR.edge} stroke={theme.colors.primary} strokeWidth={1.5} strokeLinecap="round" fill="none" />
            <circle cx={RAZOR.pivot.cx} cy={RAZOR.pivot.cy} r={RAZOR.pivot.r} fill={theme.colors.primary} />
          </g>
        </svg>
      </div>
    ),
    { width: px, height: px },
  );
  image.headers.set("cache-control", "private, max-age=3600");
  return image;
}
