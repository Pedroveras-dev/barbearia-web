import type { DemoShopLink } from "../server/demo-shops";

const LINK = "inline-flex min-h-11 items-center rounded-ui underline underline-offset-4 hover:no-underline";

/**
 * Fictitious shops to try the product (outside production only). Each one is
 * labeled as fictitious; the links go to that shop's own host.
 */
export function DemoShopsSection({ shops }: { shops: DemoShopLink[] }) {
  if (shops.length === 0) return null;
  return (
    <section aria-labelledby="demonstracao" className="flex flex-col gap-4">
      <h2 id="demonstracao" className="text-title font-semibold">
        Barbearias de demonstração
      </h2>
      <p className="max-w-prose text-muted">Sites de barbearias fictícias, para conhecer as telas. Nenhuma informação delas é real.</p>
      <ul className="flex flex-col">
        {shops.map((shop) => (
          <li key={shop.slug} className="flex flex-col gap-1 border-t border-border py-4">
            <h3 className="text-lg font-semibold">{shop.name}</h3>
            <p className="text-sm text-muted">Barbearia fictícia (demonstração)</p>
            <p className="flex flex-wrap gap-x-6">
              <a href={shop.homeUrl} className={LINK}>
                Página inicial e fila<span className="sr-only"> de {shop.name}</span>
              </a>
              <a href={shop.catalogUrl} className={LINK}>
                Vitrine de cortes<span className="sr-only"> de {shop.name}</span>
              </a>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
