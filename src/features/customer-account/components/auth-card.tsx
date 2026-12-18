import type { ReactNode } from "react";

import { BackLink } from "@/components/ui/back-link";
import { BrandLine } from "@/components/ui/brand-line";
import { Monogram } from "@/components/ui/monogram";

/** Same frame as the staff sign-in: the shop's line, monogram and name above the form. */
export function CustomerAuthCard({ shopName, monogram, title, children }: { shopName: string; monogram: string; title: string; children: ReactNode }) {
  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-4 pt-4">
        <BackLink href="/acesso" label="Voltar" />
      </div>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="overflow-hidden rounded-card border border-border bg-surface">
          <BrandLine />
          <div className="flex flex-col gap-7 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <Monogram text={monogram} />
              <div>
                <p className="text-muted">{shopName}</p>
                <h1 className="text-title font-semibold">{title}</h1>
              </div>
            </div>
            {children}
          </div>
        </div>
      </main>
    </>
  );
}
