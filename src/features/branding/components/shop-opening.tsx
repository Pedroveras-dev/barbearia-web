import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { Monogram } from "@/components/ui/monogram";
import type { DemoArt } from "@/server/branding/content";
import type { ShopId } from "@/server/db/shop-id";

import { demoArtOf } from "../demo-art";
import { getShopLogo } from "../server/shop-logo";

/**
 * Opening of the home page (Figma C1 "abertura"): 320 px photo darkened top
 * and bottom, the monogram and "Entrar" on top, the shop's name (wordmark in
 * the demonstration) and the neighborhood line at the bottom. Without a photo
 * the same block sits on the shop's dark sign color, the name in Archivo.
 */
export async function ShopOpening({ shopId, name, monogram, neighborhood, art, children }: { shopId: ShopId; name: string; monogram: string; neighborhood?: string; art?: DemoArt; children: ReactNode }) {
  const demo = demoArtOf(art);
  const logo = await getShopLogo(shopId);
  return (
    <header className={`relative h-80 overflow-hidden ${demo ? "" : "bg-sign"}`}>
      {demo ? <Image src={demo.opening} alt="" priority sizes="(min-width: 48rem) 768px, 100vw" className="absolute inset-0 size-full object-cover" /> : null}
      <div aria-hidden="true" className="absolute inset-0" style={{ backgroundImage: "linear-gradient(180deg, rgba(13,20,18,.55) 0%, rgba(13,20,18,0) 35%, rgba(13,20,18,.1) 55%, rgba(13,20,18,.85) 100%)" }} />
      <div className="relative mx-auto flex h-full w-full max-w-3xl flex-col px-4 pt-3.5">
        <div className="flex items-center gap-2.5">
          <Link href="/" aria-label={`${name}, início`} className="rounded-full">
            {logo ? (
              <Image src={logo.url} alt="" width={logo.width} height={logo.height} unoptimized className="size-10 rounded-full object-contain" />
            ) : (
              <Monogram text={monogram} symbol={demo?.symbol ?? null} />
            )}
          </Link>
          <span className="flex-1" />
          {children}
        </div>
        <div className="mt-auto flex flex-col gap-1 pb-[18px]">
          <h1 className="text-white">
            {demo ? <Image src={demo.wordmark} alt={name} width={261.5} height={114.286} unoptimized className="h-[114.286px] w-[261.5px]" /> : <span className="font-urbano text-urbano-display font-bold tracking-[-0.01em]">{name}</span>}
          </h1>
          {neighborhood ? <p className="text-sm text-[#DBE3DE]">{neighborhood}</p> : null}
        </div>
      </div>
    </header>
  );
}
