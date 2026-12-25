import Link from "next/link";

import { catalogHref, type PublicCategory } from "../contracts";

// Figma "chip": 44 px, radius 8, Label 16 Medium; active in the shop's color, inactive on the surface with a secondary-text border.
const PILL = "inline-flex min-h-11 items-center gap-1 rounded-ui border px-4 text-base font-medium";
const IDLE = `${PILL} border-muted bg-surface text-foreground`;
const ACTIVE = `${PILL} border-primary bg-primary text-on-primary`;

/**
 * Category filter as plain links: the URL is the only state, so it works
 * without JavaScript, survives reload/copy/Back and is the same for every visitor.
 * `active` is null for "Todos"; `undefined` marks nothing (invalid link).
 */
export function CategoryFilter({ categories, total, active }: { categories: PublicCategory[]; total: number; active: string | null | undefined }) {
  const items = [{ slug: null, label: "Todos", count: total }, ...categories];
  return (
    <nav aria-label="Categorias de corte">
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => {
          const current = item.slug === active;
          return (
            <li key={item.slug ?? "todos"}>
              <Link href={catalogHref({ categoria: item.slug })} scroll={false} aria-current={current ? "page" : undefined} className={current ? ACTIVE : IDLE}>
                {item.label}
                <span className="tabular-nums">({item.count})</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
