import Link from "next/link";

import { bookingHref } from "../contracts";
import type { BarberChoice } from "../server/public";

/**
 * "Serviços" on the home page: what the shop registered, with price and
 * duration; each line opens the booking with that service already chosen.
 */
export function ServiceMenu({ barbers }: { barbers: BarberChoice[] }) {
  if (barbers.length === 0) return null;
  const many = barbers.length > 1;
  return (
    <section aria-labelledby="servicos" className="flex flex-col gap-4">
      <h2 id="servicos" className="text-title font-semibold">
        Serviços
      </h2>
      {barbers.map((barber) => (
        <div key={barber.barberId} className="flex flex-col gap-2">
          {many ? <h3 className="font-semibold">Com {barber.name}</h3> : null}
          <ul className="flex flex-col divide-y divide-border rounded-card border border-border">
            {barber.services.map((service) => (
              <li key={service.serviceId}>
                <Link href={bookingHref({ barbeiro: barber.barberId, servico: service.serviceId })} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3">
                  <span className="flex flex-col">
                    <span className="font-medium">{service.name}</span>
                    <span className="text-sm text-muted">{service.duration}</span>
                  </span>
                  <span className="flex items-center gap-2 font-semibold tabular-nums">
                    {service.price}
                    <span aria-hidden="true" className="text-muted">
                      ›
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
