import Link from "next/link";

import { Notice } from "@/components/ui/notice";

import type { PanelHaircutView, SlotView } from "../../panel-types";
import { HaircutForm } from "./haircut-form";
import { HaircutDelete, HaircutPublication } from "./haircut-publication";
import { PhotoSlot } from "./photo-slot";

/** Edit page of one haircut: publication, text, the three photo slots and deletion. */
export function HaircutEditor({ haircut, slots, problem, created }: { haircut: PanelHaircutView; slots: SlotView[]; problem: string | null; created: boolean }) {
  const visibleImages = slots.filter((slot) => slot.status === "published" || slot.status === "demo").length;
  const hasUploads = slots.some((slot) => slot.status !== "empty" && slot.status !== "demo");

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <Link href="/painel/cortes" className="inline-flex min-h-11 items-center self-start rounded-ui underline underline-offset-4">
          Voltar para os cortes
        </Link>
        <h1 className="text-title font-semibold">{haircut.name}</h1>
      </div>
      {created ? <Notice tone="success">Rascunho criado. Ele não aparece no site até ser publicado.</Notice> : null}

      <HaircutPublication haircut={haircut} visibleImages={visibleImages} />

      <section aria-labelledby="texto-corte" className="flex flex-col gap-4">
        <h2 id="texto-corte" className="text-lead font-semibold">
          Texto do corte
        </h2>
        <HaircutForm haircut={haircut} />
      </section>

      <section aria-labelledby="fotos-corte" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="fotos-corte" className="text-lead font-semibold">
            Fotos
          </h2>
          <p className="max-w-prose text-muted">
            Cada foto passa por três passos: enviar, registrar a autorização do cliente e publicar. Só fotos autorizadas e publicadas aparecem no site.
          </p>
        </div>
        {problem ? <Notice tone="error">{problem}</Notice> : null}
        <div className="flex flex-col gap-4">
          {slots.map((slot) => (
            <PhotoSlot key={slot.kind} slot={slot} haircutId={haircut.id} haircutPublished={haircut.status === "published"} />
          ))}
        </div>
      </section>

      <HaircutDelete haircut={haircut} hasUploads={hasUploads} />
    </div>
  );
}
