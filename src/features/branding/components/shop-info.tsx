import { buttonClasses } from "@/components/ui/button";

import type { ShopInfo as ShopInfoData } from "../server/shop-info";

/**
 * Address, contact and weekly hours of the shop selected by the host. Each
 * block appears only when it has real data; with nothing configured the whole
 * section is omitted (no placeholder address or phone).
 */
export function ShopInfo({ info }: { info: ShopInfoData | null }) {
  if (!info || (!info.address && info.contacts.length === 0 && !info.hours)) return null;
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
          <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            {info.hours.map((day) => (
              <div key={day.day} className="contents">
                <dt className="text-muted">{day.label}</dt>
                <dd>{day.text}</dd>
              </div>
            ))}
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
