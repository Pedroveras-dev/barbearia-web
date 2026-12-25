import type { RefObject } from "react";

import type { BarberChoice } from "../server/public";
import { PriceLine } from "./price-table";

export type ServiceOption = { serviceId: string; name: string; duration: string; price: string; from: boolean };

/** One line per service, even when several barbers offer it; "a partir de" when their prices differ. */
export function uniqueServices(barbers: BarberChoice[]): ServiceOption[] {
  const byId = new Map<string, { option: ServiceOption; cents: number[] }>();
  for (const barber of barbers) {
    for (const s of barber.services) {
      const seen = byId.get(s.serviceId);
      if (!seen) byId.set(s.serviceId, { option: { serviceId: s.serviceId, name: s.name, duration: s.duration, price: s.price, from: false }, cents: [s.priceCents] });
      else {
        seen.cents.push(s.priceCents);
        if (s.priceCents < Math.min(...seen.cents.slice(0, -1))) seen.option.price = s.price;
        seen.option.from = new Set(seen.cents).size > 1;
      }
    }
  }
  return [...byId.values()].map((v) => v.option);
}

/** "R$ 45,00" → "45"; "R$ 42,50" → "42,50" (the wall price of the Figma "preco" line). */
const wall = (price: string) => price.replace(/^R\$\s*/, "").replace(/,00$/, "");

type Heading = RefObject<HTMLHeadingElement | null>;

/** Figma C5 "Serviço": the price list itself, one tap per line (no cards). */
export function ServiceStep({ headingRef, services, selected, onChoose }: { headingRef: Heading; services: ServiceOption[]; selected: string | null; onChoose: (id: string) => void }) {
  return (
    <section aria-labelledby="passo-servico" data-step="" className="flex flex-col gap-4">
      <h2 id="passo-servico" ref={headingRef} tabIndex={-1} className="text-title-3 font-semibold outline-none">
        Escolha o serviço
      </h2>
      <ul className="flex flex-col">
        {services.map((s) => (
          <li key={s.serviceId}>
            <button type="button" aria-pressed={selected === s.serviceId} onClick={() => onChoose(s.serviceId)} className="block min-h-14 w-full text-left">
              <PriceLine name={s.name} price={wall(s.price)} detail={s.from ? `${s.duration} · a partir de` : s.duration} className="py-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Figma C6 "Profissional": a line per barber with the price, divider below; the chosen one gets a 2 px divider. */
export function BarberStep({ headingRef, barbers, serviceId, selected, onChoose }: { headingRef: Heading; barbers: BarberChoice[]; serviceId: string; selected: string | null; onChoose: (b: BarberChoice) => void }) {
  return (
    <section aria-labelledby="passo-profissional" data-step="" className="flex flex-col gap-4">
      <h2 id="passo-profissional" ref={headingRef} tabIndex={-1} className="text-title-3 font-semibold outline-none">
        Escolha o profissional
      </h2>
      <ul className="flex flex-col">
        {barbers.map((b) => {
          const offer = b.services.find((s) => s.serviceId === serviceId);
          const on = selected === b.barberId;
          return (
            <li key={b.barberId}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChoose(b)}
                className={`flex min-h-[72px] w-full items-center gap-3 py-5 text-left text-base font-semibold ${on ? "border-b-2 border-foreground" : "border-b border-border"}`}
              >
                <span className="min-w-0 flex-1">{b.name}</span>
                {offer ? <span className="whitespace-nowrap tabular-nums">{offer.price}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
