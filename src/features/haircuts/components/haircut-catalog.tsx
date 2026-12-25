import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import { catalogHref, type CatalogResult, type ParsedSelection } from "../contracts";
import { CategoryFilter } from "./category-filter";
import { catalogSummary, catalogView, hasFilter } from "./catalog-copy";
import { HaircutList } from "./haircut-card";

/**
 * Public catalog screen (/cortes). Everything comes from the URL selection the
 * page parsed and the server result; there is no client state, so the same
 * URL always rebuilds the same list.
 */
export function HaircutCatalog({ result, requested }: { result: CatalogResult; requested: ParsedSelection }) {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <h1 className="font-urbano text-urbano-display font-bold tracking-[-0.01em]">Cortes</h1>
        <p className="text-base text-muted">Veja os cortes que a barbearia faz e filtre por categoria.</p>
      </div>
      {result.status === "unavailable" ? <Unavailable requested={requested} /> : <Loaded result={result} />}
    </div>
  );
}

function Loaded({ result }: { result: Extract<CatalogResult, { status: "ok" }> }) {
  const view = catalogView(result);
  const active = result.problem === "invalid" ? undefined : result.selection.categoria;
  return (
    <>
      {result.total > 0 && result.categories.length > 0 ? <CategoryFilter categories={result.categories} total={result.total} active={active} /> : null}
      <div className="flex flex-col gap-4">
        {/* Same element in every state, so screen readers announce each change of the list. */}
        <p role="status" className="text-base font-medium">
          {catalogSummary(result)}
        </p>
        {view === "invalid" || view === "no-results" ? (
          <p className="max-w-prose text-muted">
            {result.categories.length > 0 ? "Escolha uma das categorias acima ou veja todos os cortes." : "Veja todos os cortes."}
          </p>
        ) : null}
        {view === "empty-shop" ? <p className="max-w-prose text-muted">Quando houver cortes publicados, eles aparecerão aqui.</p> : null}
      </div>
      {view === "list" ? <HaircutList haircuts={result.haircuts} heading="h2" /> : null}
      {hasFilter(result) ? (
        <div>
          <ButtonLink href={catalogHref({ categoria: null })} variant="secondary">
            Limpar filtros
          </ButtonLink>
        </div>
      ) : null}
    </>
  );
}

function Unavailable({ requested }: { requested: ParsedSelection }) {
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="error">Não foi possível carregar os cortes agora. Tente de novo em instantes.</Notice>
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={catalogHref(requested)}>Tentar de novo</ButtonLink>
        {requested.categoria || requested.problem ? (
          <ButtonLink href={catalogHref({ categoria: null })} variant="secondary">
            Limpar filtros
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}
