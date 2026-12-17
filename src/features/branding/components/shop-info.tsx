import { buttonClasses } from "@/components/ui/button";

import type { ShopInfo as ShopInfoData } from "../server/shop-info";

/**
 * Address, contact and weekly hours of the shop selected by the host. Each
 * block appears only when it has real data; with nothing configured the whole
 * section is omitted (no placeholder address or phone).
 */
const TODAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Fortaleza", weekday: "short" });

export function ShopInfo({ info, now }: { info: ShopInfoData | null; now: Date }) {
  if (!info || (!info.address && info.contacts.length === 0 && !info.hours)) return null;
  const today = TODAY.format(now).toLowerCase();
  return (
    <section aria-labelledby="informacoes" className="flex flex-col gap-8">
      <h2 id="informacoes" className="text-title font-semibold">
        {heading(info)}
      </h2>

      {info.address || info.contacts.length > 0 ? (
        <div className="flex flex-col gap-4">
          {info.address ? <address className="max-w-prose text-lead not-italic">{info.address}</address> : null}
          {info.contacts.length > 0 ? (
            <ul className="flex flex-wrap gap-3">
              {info.contacts.map((contact) => (
                <li key={contact.kind}>
                  <a href={contact.href} className={buttonClasses("secondary")}>
                    <span>{contact.label}</span>
                    <span className="font-normal">{contact.display}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {info.hours ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold">Horário de funcionamento</h3>
          <dl className="flex max-w-md flex-col">
            {info.hours.map((day) => {
              const current = day.day === today;
              return (
                <div key={day.day} className={`flex justify-between gap-4 border-b border-border py-2.5 last:border-b-0 ${current ? "font-semibold" : ""}`}>
                  <dt className={`whitespace-nowrap ${current ? "text-foreground" : "text-muted"}`}>
                    {day.label}
                    {current ? <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-sm">hoje</span> : null}
                  </dt>
                  <dd className="flex flex-col items-end text-right tabular-nums">
                    {day.text.split(" e ").map((part) => (
                      <span key={part}>{part}</span>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="text-sm text-muted">Feriados podem alterar o horário.</p>
        </div>
      ) : null}
    </section>
  );
}

/** Names only what the section really shows, e.g. "Endereço e horário". */
function heading(info: ShopInfoData): string {
  const parts = [info.address ? "endereço" : null, info.contacts.length > 0 ? "contato" : null, info.hours ? "horário" : null].filter(
    (part): part is string => part !== null,
  );
  const text = parts.length === 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
