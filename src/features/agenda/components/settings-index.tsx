import Link from "next/link";

import { Notice } from "@/components/ui/notice";

import { settingsHref, type SettingsItem } from "../settings-sections";

/** One settings line: title, what is set today and where it leads (56 px). */
export function SettingsCard({ href, title, summary, missing = false }: { href: string; title: string; summary?: string; missing?: boolean }) {
  return (
    <Link href={href} className="flex min-h-14 items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 hover:border-foreground">
      <span className="flex flex-col">
        <span className="font-semibold">{title}</span>
        {summary ? <span className={`text-sm ${missing ? "font-semibold" : "text-muted"}`}>{summary}</span> : null}
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  );
}

/** Owner's index of the agenda settings, saying what is missing for customers to book. */
export function SettingsIndex({ items }: { items: SettingsItem[] }) {
  const missing = items.filter((i) => i.missing);
  return (
    <section aria-labelledby="ajustes-barbearia" className="flex flex-col gap-3">
      <h2 id="ajustes-barbearia" className="text-lead font-semibold">
        Da barbearia
      </h2>
      {missing.length > 0 ? <Notice>Para receber reservas pelo site, falta completar: {missing.map((i) => i.title).join(", ")}.</Notice> : null}
      <ul className="flex flex-col gap-3">
        {items.map((i) => (
          <li key={i.section}>
            <SettingsCard href={settingsHref(i.section)} title={i.title} summary={i.summary} missing={i.missing} />
          </li>
        ))}
      </ul>
    </section>
  );
}
