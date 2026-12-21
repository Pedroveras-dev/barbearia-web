import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { BackLink } from "@/components/ui/back-link";
import { BrandLine } from "@/components/ui/brand-line";
import { Monogram } from "@/components/ui/monogram";
import type { ShopId } from "@/server/db/shop-id";

import { getShopLogo } from "../server/shop-logo";

/**
 * Same header for every shop; identity comes only from theme tokens and data.
 * With `shopId`, the shop's uploaded logo replaces the monogram when there is
 * one (decorative: the link's accessible name stays the shop's name). The
 * logo is shown `unoptimized`, so no optimizer copy outlives a replacement.
 */
type Back = { href: string; label: string };

/**
 * With `back`, an arrow pointing left opens the header's top-left corner
 * (Jp, 17/12/2026), like an app bar: one row, no extra line above the title.
 * With `panel`, the shop's name leads to the panel's first screen instead of
 * the public site, which has its own tab ("Site").
 */
export async function ShopHeader({ name, monogram, shopId, back, panel = false, children }: { name: string; monogram: string; shopId?: ShopId; back?: Back; panel?: boolean; children?: ReactNode }) {
  const logo = shopId ? await getShopLogo(shopId) : null;
  return (
    <header className="border-b border-border bg-background">
      <BrandLine />
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3">
        {back ? <BackLink href={back.href} label={back.label} /> : null}
        <Link href={panel ? "/painel" : "/"} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-ui font-semibold">
          {logo ? (
            <Image src={logo.url} alt="" aria-hidden="true" width={logo.width} height={logo.height} unoptimized className="size-11 shrink-0 rounded-card object-contain" />
          ) : (
            <Monogram text={monogram} />
          )}
          <span className="truncate leading-tight">{name}</span>
        </Link>
        {children}
      </div>
    </header>
  );
}
