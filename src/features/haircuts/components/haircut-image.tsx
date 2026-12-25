import Image from "next/image";
import type { ReactNode } from "react";

import type { PublicPhoto } from "../contracts";
import { findDemoAsset } from "../demo-assets/registry";

type Variant = "thumb" | "cover" | "pair";

const SIZES: Record<Variant, string> = {
  thumb: "112px",
  cover: "(min-width: 48rem) 736px, calc(100vw - 2rem)",
  pair: "(min-width: 40rem) 22rem, calc(100vw - 4rem)",
};

/**
 * One catalog image. Demo illustrations carry the visible caption "Imagem de
 * demonstração"; unknown asset keys render nothing (never a broken
 * placeholder). SVG sources skip the Image Optimization API automatically
 * (Next 16 default, `dangerouslyAllowSVG` stays off). Uploaded photos are
 * shown `unoptimized`: the optimizer would keep copies in .next/cache/images
 * that could outlive a revocation (docs/claude/MIDIA.md §4). Width/height are
 * always explicit, so the layout does not shift.
 */
export function HaircutImage({ photo, variant, label, className = "" }: { photo: PublicPhoto; variant: Variant; label?: ReactNode; className?: string }) {
  const image = imageOf(photo, variant);
  if (!image) return null;
  const demo = photo.type === "demo";
  if (!label && !demo) return <figure className={`flex flex-col gap-1.5 ${className}`}>{image}</figure>;
  return (
    <figure className={`flex flex-col gap-1.5 ${className}`}>
      {image}
      <figcaption className={variant === "thumb" ? "text-xs leading-tight text-muted" : "text-sm text-muted"}>
        {label ? (
          <span className="block text-lead font-semibold text-foreground">
            {label}
            {demo ? <span className="sr-only">, </span> : null}
          </span>
        ) : null}
        {demo ? "Imagem de demonstração" : null}
      </figcaption>
    </figure>
  );
}

function imageOf(photo: PublicPhoto, variant: Variant): ReactNode {
  const classes = "h-auto w-full rounded-ui border border-border";
  if (photo.type === "media") {
    return <Image src={photo.url} alt={photo.alt} width={photo.width} height={photo.height} sizes={SIZES[variant]} unoptimized className={classes} />;
  }
  const asset = findDemoAsset(photo.asset);
  if (!asset) return null;
  return <Image src={asset} alt={photo.alt} width={asset.width} height={asset.height} sizes={SIZES[variant]} className={classes} />;
}

/**
 * A photo cropped to its box (Figma: vitrine thumbnails, home strip, detail
 * cover): the caller sizes the box; the image covers it. Same sources and
 * rules as HaircutImage, without a caption.
 */
export function HaircutPhoto({ photo, sizes, className = "", priority = false }: { photo: PublicPhoto; sizes: string; className?: string; priority?: boolean }) {
  const classes = `object-cover ${className}`;
  if (photo.type === "media") {
    return <Image src={photo.url} alt={photo.alt} width={photo.width} height={photo.height} sizes={sizes} unoptimized className={classes} />;
  }
  const asset = findDemoAsset(photo.asset);
  if (!asset) return null;
  return <Image src={asset} alt={photo.alt} width={asset.width} height={asset.height} sizes={sizes} priority={priority} className={classes} />;
}
