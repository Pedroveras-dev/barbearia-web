import type { RefObject } from "react";

import type { BarberChoice } from "../server/public";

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

const card = (on: boolean) =>
  `flex min-h-16 w-full items-center justify-between gap-4 rounded-card border-2 px-4 py-3 text-left ${on ? "border-primary bg-surface" : "border-border bg-background hover:border-foreground"}`;

type Heading = RefObject<HTMLHeadingElement | null>;

export function ServiceStep({ headingRef, services, selected, onChoose }: { headingRef: Heading; services: ServiceOption[]; selected: string | null; onChoose: (id: string) => void }) {
  return (
    <section aria-labelledby="passo-servico" className="flex flex-col gap-4">
      <h2 id="passo-servico" ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
        Escolha o serviço
      </h2>
      <ul className="flex flex-col gap-3">
        {services.map((s) => (
          <li key={s.serviceId}>
            <button type="button" aria-pressed={selected === s.serviceId} onClick={() => onChoose(s.serviceId)} className={card(selected === s.serviceId)}>
              <span className="flex flex-col">
                <span className="font-semibold">{s.name}</span>
                <span className="text-sm text-muted">{s.duration}</span>
              </span>
              <span className="font-semibold tabular-nums">{s.from ? `a partir de ${s.price}` : s.price}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BarberStep({ headingRef, barbers, serviceId, selected, onChoose }: { headingRef: Heading; barbers: BarberChoice[]; serviceId: string; selected: string | null; onChoose: (b: BarberChoice) => void }) {
  return (
    <section aria-labelledby="passo-profissional" className="flex flex-col gap-4">
      <h2 id="passo-profissional" ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
        Escolha o profissional
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {barbers.map((b) => {
          const offer = b.services.find((s) => s.serviceId === serviceId);
          return (
            <li key={b.barberId}>
              <button type="button" aria-pressed={selected === b.barberId} onClick={() => onChoose(b)} className={card(selected === b.barberId)}>
                <span className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full bg-primary font-semibold text-on-primary">
                    {b.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="font-semibold">{b.name}</span>
                </span>
                {offer ? <span className="font-semibold tabular-nums">{offer.price}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
