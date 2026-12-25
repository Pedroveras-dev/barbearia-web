import Image, { type StaticImageData } from "next/image";

/**
 * The shop's mark when it has no uploaded logo (Figma "monogram"): a 40 px
 * circle in the shop's color with the initials, or with the demonstration
 * shop's white symbol. Decorative: the link around it carries the name.
 */
export function Monogram({ text, symbol }: { text: string; symbol?: StaticImageData | null }) {
  return (
    <span aria-hidden="true" data-monogram={text} className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-on-primary">
      {symbol ? <Image src={symbol} alt="" width={24.8} height={24.8} className="size-[24.8px]" unoptimized /> : text}
    </span>
  );
}
