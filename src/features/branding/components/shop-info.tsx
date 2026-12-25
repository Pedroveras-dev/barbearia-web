import type { ShopInfo as ShopInfoData } from "../server/shop-info";

/**
 * Address, contact and weekly hours (Figma C1 "endereco-contato-horario").
 * Each row appears only with real data; with nothing configured the whole
 * block is omitted (no placeholder address or phone). The address's second
 * line is what follows " — " in the stored address.
 */
const TODAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Fortaleza", weekday: "short" });

export function ShopInfo({ info, now }: { info: ShopInfoData | null; now: Date }) {
  if (!info || (!info.address && info.contacts.length === 0 && !info.hours)) return null;
  const today = TODAY.format(now).toLowerCase();
  const [street, area] = splitAddress(info.address);
  return (
    <section aria-label="Endereço, contato e horário" className="flex flex-col border-t border-border">
      {street ? (
        <div className="flex gap-4 border-b border-border py-3.5">
          <h2 className="w-[4.5rem] shrink-0 text-sm text-muted">Endereço</h2>
          <address className="flex min-w-0 flex-1 flex-col gap-0.5 not-italic">
            <span className="text-base">{street}</span>
            {area ? <span className="text-sm text-muted">{area}</span> : null}
          </address>
        </div>
      ) : null}
      {info.contacts.map((contact) => (
        <a key={contact.kind} href={contact.href} target={contact.kind === "whatsapp" ? "_blank" : undefined} rel={contact.kind === "whatsapp" ? "noopener noreferrer" : undefined} className="flex gap-4 border-b border-border py-3.5">
          <span className="w-[4.5rem] shrink-0 text-sm text-muted">Contato</span>
          <span className="min-w-0 flex-1 text-base">
            {contact.label} {contact.display}
            {contact.kind === "whatsapp" ? <span className="sr-only"> (abre o WhatsApp)</span> : null}
          </span>
        </a>
      ))}

      {info.hours ? (
        <div className="flex flex-col gap-2 pt-5">
          <h2 className="text-title-3 font-semibold">Horário de funcionamento</h2>
          <dl className="flex flex-col">
            {info.hours.map((day) => {
              const current = day.day === today;
              return (
                <div key={day.day} className="flex items-start gap-3 border-b border-border py-2.5 last:border-b-0">
                  <dt className={`flex flex-1 items-center gap-2 whitespace-nowrap ${current ? "font-semibold text-foreground" : "text-muted"}`}>
                    {day.label}
                    {current ? <span className="rounded-full bg-surface px-2 py-0.5 text-sm font-normal text-foreground">hoje</span> : null}
                  </dt>
                  <dd className={`flex flex-col items-end text-right whitespace-nowrap tabular-nums ${current ? "font-semibold" : ""}`}>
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

/** "Rua X, 123 — Aldeota, Fortaleza/CE" → ["Rua X, 123", "Aldeota, Fortaleza/CE"]. */
export function splitAddress(address: string | null): [string | null, string | null] {
  if (!address) return [null, null];
  const [street, ...rest] = address.split(" — ");
  return [street?.trim() || null, rest.join(" — ").trim() || null];
}

/** Footer line of the inner pages (Figma C2 "footer"): "Rua X, 123 · Aldeota". */
export function addressLine(address: string | undefined): string | null {
  const [street, area] = splitAddress(address ?? null);
  if (!street) return null;
  const district = area?.split(",")[0]?.trim();
  return district ? `${street} · ${district}` : street;
}
