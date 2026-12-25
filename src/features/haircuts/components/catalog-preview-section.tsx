import Link from "next/link";

import { Notice } from "@/components/ui/notice";

import type { CatalogPreview } from "../contracts";
import { HaircutPhoto } from "./haircut-image";

/**
 * "Cortes da casa" on the home page (Figma C1 "cortes"): a strip of 200 × 250
 * photos that scrolls sideways, name and category below, and "Ver os N" to
 * /cortes. Renders nothing when the shop has not published any.
 */
export function CatalogPreviewSection({ preview }: { preview: CatalogPreview }) {
  if (preview.status === "unavailable") {
    return <Notice tone="error">Não foi possível carregar os cortes agora. Tente de novo em instantes.</Notice>;
  }
  const withPhoto = preview.haircuts.filter((h) => h.cover);
  if (preview.total === 0 || withPhoto.length === 0) return null;
  return (
    <section aria-labelledby="cortes" className="flex flex-col gap-4">
      <div className="flex items-baseline gap-2">
        <h2 id="cortes" className="flex-1 font-urbano text-urbano-title font-bold">
          Cortes da casa
        </h2>
        <Link href="/cortes" className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4 hover:no-underline">
          Ver os {preview.total}
        </Link>
      </div>
      <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
        {withPhoto.map((haircut) =>
          haircut.cover ? (
            <li key={haircut.slug} className="shrink-0 snap-start">
              <Link href={`/cortes/${haircut.slug}`} className="flex w-[200px] flex-col gap-2">
                <HaircutPhoto photo={haircut.cover} sizes="200px" className="h-[250px] w-[200px] rounded-[4px]" />
                <span className="flex flex-col">
                  <span className="text-base font-medium">{haircut.name}</span>
                  {haircut.category ? <span className="text-sm text-muted">{haircut.category.label}</span> : null}
                </span>
              </Link>
            </li>
          ) : null,
        )}
      </ul>
    </section>
  );
}
