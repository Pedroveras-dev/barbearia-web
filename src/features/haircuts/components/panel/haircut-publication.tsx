"use client";

import { Button } from "@/components/ui/button";

import { deleteHaircutAction, setHaircutStatusAction } from "../../actions";
import type { PanelHaircutView } from "../../panel-types";
import { ActionMessage } from "./panel-parts";
import { StatusLabel } from "./status-label";
import { usePanelForm } from "./use-panel-form";

/** Publication of the haircut, independent of its photos (each photo is published on its own). */
export function HaircutPublication({ haircut, visibleImages }: { haircut: PanelHaircutView; visibleImages: number }) {
  const { state, pending, formAction, submit } = usePanelForm(setHaircutStatusAction, { resetOnSuccess: false });
  const published = haircut.status === "published";

  return (
    <section aria-labelledby="publicacao" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <h2 id="publicacao" className="text-lead font-semibold">
        Publicação
      </h2>
      <StatusLabel status={published ? "haircut_published" : "haircut_draft"} />
      <p className="text-muted">
        {published
          ? `Aparece em /cortes/${haircut.slug} ${visibleImages === 0 ? "sem imagens" : visibleImages === 1 ? "com 1 imagem" : `com ${visibleImages} imagens`}. Fotos sem autorização ou não publicadas nunca aparecem.`
          : "Não aparece no site; só o painel mostra este corte. As fotos publicadas dele aparecem quando o corte for publicado."}
      </p>
      <form action={formAction} onSubmit={(event) => submit(event)} noValidate>
        <input type="hidden" name="corte" value={haircut.id} />
        <input type="hidden" name="revisao" value={haircut.revision} />
        <input type="hidden" name="situacao" value={published ? "rascunho" : "publicado"} />
        <Button type="submit" size="lg" variant={published ? "secondary" : "primary"} pending={pending} pendingLabel="Salvando…">
          {published ? "Retirar da publicação" : "Publicar no site"}
        </Button>
      </form>
      <ActionMessage state={state} />
    </section>
  );
}

/**
 * Deleting is behind a disclosure (works without JavaScript and by keyboard).
 * Refused on the server while uploaded photos exist; demo illustrations go
 * with the haircut.
 */
export function HaircutDelete({ haircut, hasUploads }: { haircut: PanelHaircutView; hasUploads: boolean }) {
  const { state, pending, formAction, submit } = usePanelForm(deleteHaircutAction, { resetOnSuccess: false });
  return (
    <section aria-labelledby="excluir-corte" className="flex flex-col gap-3">
      <h2 id="excluir-corte" className="text-lead font-semibold">
        Excluir corte
      </h2>
      {hasUploads ? (
        <p className="text-muted">Este corte tem fotos enviadas. Exclua as fotos primeiro; depois o corte pode ser excluído.</p>
      ) : (
        <details className="flex flex-col gap-3">
          <summary className="min-h-11 cursor-pointer content-center rounded-ui font-medium underline underline-offset-4">Quero excluir este corte</summary>
          <form action={formAction} onSubmit={(event) => submit(event)} noValidate className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="corte" value={haircut.id} />
            <input type="hidden" name="revisao" value={haircut.revision} />
            <p className="text-muted">O corte sai do painel e do site, e o endereço /cortes/{haircut.slug} deixa de funcionar. Não dá para desfazer.</p>
            <div>
              <Button type="submit" size="lg" variant="secondary" pending={pending} pendingLabel="Excluindo…">
                Excluir definitivamente
              </Button>
            </div>
          </form>
        </details>
      )}
      <ActionMessage state={state} />
    </section>
  );
}
