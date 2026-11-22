"use client";

import { Button } from "@/components/ui/button";

import { createHaircutAction, updateHaircutAction } from "../../actions";
import { HAIRCUT_LIMITS } from "../../panel-contracts";
import type { PanelHaircutView } from "../../panel-types";
import { ActionMessage, Field, TextArea } from "./panel-parts";
import { fieldError, usePanelForm } from "./use-panel-form";

/**
 * Text of a haircut. New haircuts are always drafts; publishing is a separate
 * step. On edit the form carries the revision it was loaded with, so a save
 * from a stale tab changes nothing. The address (slug) is fixed at creation.
 */
export function HaircutForm({ haircut }: { haircut?: PanelHaircutView }) {
  const editing = Boolean(haircut);
  const { state, pending, formAction, submit } = usePanelForm(editing ? updateHaircutAction : createHaircutAction, { resetOnSuccess: false });

  return (
    <form action={formAction} onSubmit={(event) => submit(event)} noValidate className="flex flex-col gap-5">
      {haircut ? (
        <>
          <input type="hidden" name="corte" value={haircut.id} />
          <input type="hidden" name="revisao" value={haircut.revision} />
        </>
      ) : null}
      <Field
        label="Nome do corte"
        name="nome"
        defaultValue={haircut?.name}
        maxLength={HAIRCUT_LIMITS.nameMax}
        autoComplete="off"
        required
        error={fieldError(state, "nome")}
        hint={haircut ? `Endereço no site: /cortes/${haircut.slug} (não muda ao renomear, para os links compartilhados continuarem funcionando).` : "O endereço no site é criado a partir do nome e não muda depois."}
      />
      <TextArea
        label="Descrição (opcional)"
        name="descricao"
        defaultValue={haircut?.description}
        maxLength={HAIRCUT_LIMITS.descriptionMax}
        error={fieldError(state, "descricao")}
        hint={`Até ${HAIRCUT_LIMITS.descriptionMax} caracteres.`}
      />
      <Field
        label="Categoria (opcional)"
        name="categoria"
        defaultValue={haircut?.categoryLabel}
        maxLength={HAIRCUT_LIMITS.categoryMax}
        autoComplete="off"
        error={fieldError(state, "categoria")}
        hint="Usada no filtro da vitrine, por exemplo Degradê ou Barba. Se outra categoria da barbearia já tiver o mesmo nome, o nome dela é mantido."
      />
      <Field
        label="Posição na vitrine"
        name="posicao"
        defaultValue={String(haircut?.position ?? 0)}
        inputMode="numeric"
        autoComplete="off"
        className="max-w-32"
        error={fieldError(state, "posicao")}
        hint="Número de 0 a 9999. Os menores aparecem primeiro; empates seguem a ordem alfabética."
      />
      <ActionMessage state={state} />
      <div>
        <Button type="submit" size="lg" pending={pending} pendingLabel="Salvando…">
          {editing ? "Salvar alterações" : "Criar rascunho"}
        </Button>
      </div>
    </form>
  );
}
