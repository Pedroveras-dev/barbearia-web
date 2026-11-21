import Image from "next/image";
import type { ReactNode } from "react";

import type { PublicPhoto } from "../contracts";
import { DEMO_ASSET_SIZE, findDemoAsset } from "../demo-assets/registry";

type Variant = "thumb" | "cover" | "pair";

const SIZES: Record<Variant, string> = {
  thumb: "112px",
  cover: "(min-width: 48rem) 736px, calc(100vw - 2rem)",
  pair: "(min-width: 40rem) 22rem, calc(100vw - 4rem)",
};

/**
 * One catalog image with its visible "Imagem de demonstração" caption.
 * Unknown asset keys render nothing (never a broken placeholder). SVG
 * sources skip the Image Optimization API automatically (Next 16 default,
 * `dangerouslyAllowSVG` stays off); width/height are passed explicitly.
 */
export function HaircutImage({ photo, variant, label, className = "" }: { photo: PublicPhoto; variant: Variant; label?: ReactNode; className?: string }) {
  const asset = findDemoAsset(photo.asset);
  if (!asset) return null;
  return (
    <figure className={`flex flex-col gap-1.5 ${className}`}>
      <Image
        src={asset}
        alt={photo.alt}
        width={DEMO_ASSET_SIZE.width}
        height={DEMO_ASSET_SIZE.height}
        sizes={SIZES[variant]}
        className="h-auto w-full rounded-ui border border-border"
      />
      <figcaption className={variant === "thumb" ? "text-xs leading-tight text-muted" : "text-sm text-muted"}>
        {label ? (
          <span className="block text-lead font-semibold text-foreground">
            {label}
            <span className="sr-only">, </span>
          </span>
        ) : null}
        Imagem de demonstração
      </figcaption>
    </figure>
  );
}
