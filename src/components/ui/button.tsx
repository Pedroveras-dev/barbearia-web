import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

type Variant = "primary" | "secondary" | "quiet";
type Size = "md" | "lg";

// Figma "button" (Design System): Label 16/24 Medium, radius 8, padding 20; primary in the shop
// color with white text, secondary with a 1.5 px ink border on the surface color; pressed
// darkens (primary 18 %, secondary 8 %). Sizes: site 44 px, painel 56 px.
const BASE =
  "inline-flex items-center justify-center gap-2 rounded-ui text-base leading-6 font-medium transition-[filter,background-color] disabled:cursor-not-allowed disabled:opacity-60";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-on-primary active:brightness-[0.82]",
  secondary: "border-[1.5px] border-foreground bg-surface text-foreground active:brightness-[0.92]",
  quiet: "text-foreground underline underline-offset-4 hover:no-underline",
};
const SIZES: Record<Size, string> = { md: "min-h-11 px-5", lg: "min-h-14 px-5" };

export function buttonClasses(variant: Variant = "primary", size: Size = "md", extra = ""): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${extra}`.trim();
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  pending?: boolean;
  pendingLabel?: string;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({ variant, size, pending, pendingLabel, children, className, disabled, ...props }: ButtonProps) {
  return (
    <button data-press="" {...props} disabled={disabled || pending} aria-busy={pending || undefined} className={buttonClasses(variant, size, className)}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

export function ButtonLink({ href, variant, size, children }: { href: string; variant?: Variant; size?: Size; children: ReactNode }) {
  return (
    <Link href={href} data-press="" className={buttonClasses(variant, size)}>
      {children}
    </Link>
  );
}
