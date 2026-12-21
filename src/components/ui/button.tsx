import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

type Variant = "primary" | "secondary" | "quiet";
type Size = "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-ui font-semibold transition-[filter,background-color] disabled:cursor-not-allowed disabled:opacity-60";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:brightness-110",
  secondary: "border-2 border-foreground text-foreground hover:bg-surface",
  quiet: "text-foreground underline underline-offset-4 hover:no-underline",
};
// 44 px minimum touch target; 56 px for the barber panel (guide).
const SIZES: Record<Size, string> = { md: "min-h-11 px-4", lg: "min-h-14 px-5 text-lg" };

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
    <button {...props} disabled={disabled || pending} aria-busy={pending || undefined} className={buttonClasses(variant, size, className)}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

export function ButtonLink({ href, variant, size, children }: { href: string; variant?: Variant; size?: Size; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClasses(variant, size)}>
      {children}
    </Link>
  );
}
