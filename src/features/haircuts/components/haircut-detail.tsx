import Link from "next/link";

import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import { catalogHref, type HaircutResult, type PublicHaircut } from "../contracts";
import { BeforeAfterDialog } from "./before-after-dialog";
import { HaircutImage } from "./haircut-image";

const BACK = "inline-flex min-h-11 items-center self-start rounded-ui text-foreground underline underline-offset-4 hover:no-underline";

/** Public detail screen (/cortes/<slug>) for every result state; `slug` is the requested one (retry link). */
export function HaircutDetail({ result, slug }: { result: HaircutResult; slug: string }) {
  if (result.status === "ok") return <Found haircut={result.haircut} />;
  return (
    <div className="flex flex-col gap-6">
      <Link href="/cortes" className={BACK}>
        Todos os cortes
      </Link>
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

function Found({ haircut }: { haircut: PublicHaircut }) {
  return (
    <article className="flex flex-col gap-8">
      <Link href="/cortes" className={BACK}>
        Todos os cortes
      </Link>
      <div className="flex flex-col gap-4">
        <h1 className="text-display font-semibold sm:text-6xl">{haircut.name}</h1>
        {haircut.description ? <p className="max-w-prose text-lead">{haircut.description}</p> : null}
        {haircut.category ? (
          <p className="text-muted">
            Categoria:{" "}
            <Link
              href={catalogHref({ categoria: haircut.category.slug })}
              className="inline-flex min-h-11 items-center text-foreground underline underline-offset-4 hover:no-underline"
            >
              {haircut.category.label}
            </Link>
          </p>
        ) : null}
      </div>
      {haircut.cover ? <HaircutImage photo={haircut.cover} variant="cover" /> : null}
      {haircut.beforeAfter ? <BeforeAfterDialog name={haircut.name} before={haircut.beforeAfter.before} after={haircut.beforeAfter.after} /> : null}
    </article>
  );
}
