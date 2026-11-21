import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import type { CatalogPreview } from "../contracts";
import { HaircutList } from "./haircut-card";

/**
 * Home section with the first published haircuts and a link to /cortes.
 * Renders nothing when the shop has not published any (the home keeps its
 * honest "em preparação" notice in that case).
 */
export function CatalogPreviewSection({ preview }: { preview: CatalogPreview }) {
  if (preview.status === "unavailable") {
    return <Notice tone="error">Não foi possível carregar os cortes agora. Tente de novo em instantes.</Notice>;
  }
  if (preview.total === 0) return null;
  const more = preview.total > preview.haircuts.length;
  return (
    <section aria-labelledby="cortes" className="flex flex-col gap-4">
      <h2 id="cortes" className="text-title font-semibold">
        Cortes
      </h2>
      <HaircutList haircuts={preview.haircuts} heading="h3" />
      <div>
        <ButtonLink href="/cortes" variant="secondary">
          {more ? `Ver todos os ${preview.total} cortes` : "Ver todos os cortes"}
        </ButtonLink>
      </div>
    </section>
  );
}
