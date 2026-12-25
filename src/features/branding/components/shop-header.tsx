import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { BackLink } from "@/components/ui/back-link";
import { BrandLine } from "@/components/ui/brand-line";
import { Monogram } from "@/components/ui/monogram";
import type { ShopId } from "@/server/db/shop-id";

import { demoArtOf } from "../demo-art";
import { getShopContent } from "../server/shop-branding";
import { getShopLogo } from "../server/shop-logo";

type Back = { href: string; label: string };

/**
 * Same header for every shop (Figma "top-bar"): a 4 px line in the shop's
 * color, the 40 px monogram and the name (both lead home) and, on the public
 * pages, "Entrar" (StaffEntry, passed as children). The uploaded logo replaces
 * the initials; it is decorative, the link's accessible name is the shop's.
 * The logo is shown `unoptimized`, so no optimizer copy outlives a replacement.
 * `back` (panel screens) keeps the arrow in the top-left corner; the public
 * pages put "‹ Voltar" in the page itself, as drawn in the Figma.
 */
export async function ShopHeader({ name, monogram, shopId, back, panel = false, children }: { name: string; monogram: string; shopId?: ShopId; back?: Back; panel?: boolean; children?: ReactNode }) {
  const [logo, content] = shopId ? await Promise.all([getShopLogo(shopId), getShopContent(shopId)]) : [null, null];
  const symbol = demoArtOf(content?.demoArt)?.symbol ?? null;
  return (
    <header className="border-b border-border bg-background">
      <BrandLine />
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3 py-2.5 pr-2 pl-4">
        {back ? <BackLink href={back.href} label={back.label} panel={panel} /> : null}
        <Link href={panel ? "/painel" : "/"} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-ui">
          {logo ? (
            <Image src={logo.url} alt="" aria-hidden="true" width={logo.width} height={logo.height} unoptimized className="size-10 shrink-0 rounded-full object-contain" />
          ) : (
            <Monogram text={monogram} symbol={symbol} />
          )}
          <span className="truncate text-title-3 font-semibold">{name}</span>
        </Link>
        {children}
      </div>
    </header>
  );
}
