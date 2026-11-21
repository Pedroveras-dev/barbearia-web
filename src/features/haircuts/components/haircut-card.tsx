import Link from "next/link";

import type { PublicHaircut } from "../contracts";
import { HaircutImage } from "./haircut-image";

/**
 * One row of the catalog: text first in the reading order, cover (if any) on
 * the left visually. The whole row is clickable through the name's link
 * (stretched with ::after), so the accessible name stays the haircut's name.
 */
export function HaircutCard({ haircut, heading: Heading }: { haircut: PublicHaircut; heading: "h2" | "h3" }) {
  return (
    <li className="relative flex gap-4 py-5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Heading className="text-lead font-semibold">
          <Link
            href={`/cortes/${haircut.slug}`}
            className="rounded-ui underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline"
          >
            {haircut.name}
          </Link>
        </Heading>
        {haircut.category ? <p className="text-sm text-muted">{haircut.category.label}</p> : null}
        {haircut.description ? <p className="line-clamp-2 max-w-prose text-muted">{haircut.description}</p> : null}
      </div>
      {haircut.cover ? <HaircutImage photo={haircut.cover} variant="thumb" className="order-first w-28 shrink-0" /> : null}
    </li>
  );
}

export function HaircutList({ haircuts, heading }: { haircuts: PublicHaircut[]; heading: "h2" | "h3" }) {
  return (
    <ul className="flex flex-col divide-y divide-border border-y border-border">
      {haircuts.map((haircut) => (
        <HaircutCard key={haircut.slug} haircut={haircut} heading={heading} />
      ))}
    </ul>
  );
}
