import Link from "next/link";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextBackLink } from "@/components/ui/text-back-link";

import { catalogHref, type HaircutResult, type PublicHaircut } from "../contracts";
import { BeforeAfterDialog } from "./before-after-dialog";
import { HaircutPhoto } from "./haircut-image";

/** Public detail screen (/cortes/<slug>) for every result state; `slug` is the requested one (retry link). */
export function HaircutDetail({ result, slug, booking }: { result: HaircutResult; slug: string; booking?: ReactNode }) {
  if (result.status === "ok") return <Found haircut={result.haircut} booking={booking} />;
  return (
    <div className="flex flex-col gap-6">
      <TextBackLink href="/cortes" label="Todos os cortes" />
      {result.status === "not_found" ? (
        <>
          <h1 className="text-title font-semibold sm:text-display">Corte não encontrado</h1>
          <p className="max-w-prose text-lead text-muted">Este corte não existe ou não está publicado nesta barbearia.</p>
          <div>
            <ButtonLink href="/cortes">Ver todos os cortes</ButtonLink>
          </div>
        </>
      ) : (
        <>
          <h1 className="text-title font-semibold sm:text-display">Corte indisponível agora</h1>
          <Notice tone="error">Não foi possível carregar este corte agora. Tente de novo em instantes.</Notice>
          <div>
            <ButtonLink href={`/cortes/${encodeURIComponent(slug)}`}>Tentar de novo</ButtonLink>
          </div>
        </>
      )}
    </div>
  );
}

/** Figma C3 "Detalhe do corte": back link, 360 px cover, name, description, category, then the actions. */
function Found({ haircut, booking }: { haircut: PublicHaircut; booking?: ReactNode }) {
  return (
    <article className="flex flex-col gap-6">
      <TextBackLink href="/cortes" label="Todos os cortes" />
      {haircut.cover ? <HaircutPhoto photo={haircut.cover} sizes="(min-width: 48rem) 736px, calc(100vw - 2rem)" priority className="h-[360px] w-full rounded-card" /> : null}
      <div className="flex flex-col gap-3">
        <h1 className="font-urbano text-urbano-display font-bold tracking-[-0.01em]">{haircut.name}</h1>
        {haircut.description ? <p className="text-base">{haircut.description}</p> : null}
        {haircut.category ? (
          <p className="text-base text-muted">
            Categoria:{" "}
            <Link href={catalogHref({ categoria: haircut.category.slug })} className="text-foreground underline underline-offset-4 hover:no-underline">
              {haircut.category.label}
            </Link>
          </p>
        ) : null}
      </div>
      {booking || haircut.beforeAfter ? (
        <div className="flex flex-col gap-3">
          {booking}
          {haircut.beforeAfter ? <BeforeAfterDialog name={haircut.name} before={haircut.beforeAfter.before} after={haircut.beforeAfter.after} /> : null}
        </div>
      ) : null}
    </article>
  );
}
