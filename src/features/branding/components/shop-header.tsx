import Link from "next/link";
import type { ReactNode } from "react";

import { Monogram } from "@/components/ui/monogram";
import { BrandLine } from "@/components/ui/brand-line";

/** Same header for every shop; identity comes only from theme tokens and data. */
export function ShopHeader({ name, monogram, children }: { name: string; monogram: string; children?: ReactNode }) {
  return (
    <header className="border-b border-border bg-background">
      <BrandLine />
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-4">
        <Link href="/" className="flex min-h-11 items-center gap-3 rounded-ui font-semibold">
          <Monogram text={monogram} />
          <span className="leading-tight">{name}</span>
        </Link>
        {children}
      </div>
    </header>
  );
}
