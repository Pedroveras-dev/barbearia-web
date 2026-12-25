import Link from "next/link";

import type { PublicHaircut } from "../contracts";
import { HaircutPhoto } from "./haircut-image";

/**
 * One row of the vitrine (Figma "haircut-row"): 96 px cover on the left,
 * name, category and the description in up to 2 lines. The whole row is the
 * link to /cortes/<slug> (stretched from the name, so the accessible name
 * stays the haircut's name).
 */
export function HaircutCard({ haircut, heading: Heading }: { haircut: PublicHaircut; heading: "h2" | "h3" }) {
  return (
    <li className="relative flex gap-4 border-b border-border py-5">
      {haircut.cover ? <HaircutPhoto photo={haircut.cover} sizes="96px" className="size-24 shrink-0 rounded-card" /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Heading className="text-title-3 font-semibold">
          <Link href={`/cortes/${haircut.slug}`} className="rounded-ui after:absolute after:inset-0 after:content-['']">
            {haircut.name}
          </Link>
        </Heading>
        {haircut.category ? <p className="text-sm text-muted">{haircut.category.label}</p> : null}
        {haircut.description ? <p className="line-clamp-2 text-base text-muted">{haircut.description}</p> : null}
      </div>
    </li>
  );
}

export function HaircutList({ haircuts, heading }: { haircuts: PublicHaircut[]; heading: "h2" | "h3" }) {
  return (
    <ul className="flex flex-col border-t border-border">
      {haircuts.map((haircut) => (
        <HaircutCard key={haircut.slug} haircut={haircut} heading={heading} />
      ))}
    </ul>
  );
}
