import Link from "next/link";

import type { PriceRow } from "../server/home-offer";

/**
 * One line of a price list in the shop's wall vocabulary (Figma "preco"):
 * name, dashed leader and the price in big figures; detail below. No card.
 */
export function PriceLine({ name, price, detail, className = "py-2.5" }: { name: string; price: string; detail: string; className?: string }) {
  return (
    <span className={`flex flex-col ${className}`}>
      <span className="flex items-baseline gap-2 overflow-hidden">
        <span className="text-base font-medium whitespace-nowrap">{name}</span>
        <span aria-hidden="true" className="h-[1.5px] min-w-px flex-1 border-b-[1.5px] border-dashed border-muted" />
        <span className="font-urbano text-[1.375rem] leading-[1.625rem] font-bold whitespace-nowrap">{price}</span>
      </span>
      <span className="text-sm text-muted">{detail}</span>
    </span>
  );
}

/** "Tabela de preços" on the home page (Figma C1): each line opens the booking with that service chosen. */
export function PriceTable({ rows }: { rows: PriceRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="precos" className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2">
        <h2 id="precos" className="flex-1 font-urbano text-urbano-title font-bold">
          Tabela de preços
        </h2>
        <p className="text-sm text-muted">em R$</p>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.serviceId}>
            <Link href={row.href} className="block">
              <PriceLine name={row.name} price={row.price} detail={row.detail} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
