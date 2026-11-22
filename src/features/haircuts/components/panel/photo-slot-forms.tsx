"use client";

import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { MEDIA_LIMITS, type PhotoKind } from "@/server/media/contract";

import { KIND_TO_FORM, UPLOAD_FIELD } from "../../panel-contracts";
import { Field } from "./panel-parts";
import { fieldError, type usePanelForm } from "./use-panel-form";

type SlotForm = ReturnType<typeof usePanelForm>;
const TOO_LARGE = "A imagem passa de 8 MB. Reduza o tamanho e tente de novo.";

function OperationForm({ form, operation, children, check, className = "flex flex-col gap-4" }: { form: SlotForm; operation: string; children: ReactNode; check?: (form: HTMLFormElement) => boolean; className?: string }) {
  return (
    <form action={form.formAction} onSubmit={(event) => form.submit(event, check)} noValidate className={className}>
      <input type="hidden" name="operacao" value={operation} />
      {children}
    </form>
  );
}

/** Sending never publishes: the photo stays private until it is authorized and published. */
export function UploadForm({ form, haircutId, kind, replacingDemo }: { form: SlotForm; haircutId: string; kind: PhotoKind; replacingDemo: boolean }) {
  const [localError, setLocalError] = useState<string | null>(null);
  // Convenience only: the server enforces the real limits on the decoded content.
  const check = (element: HTMLFormElement) => {
    const input = element.elements.namedItem(UPLOAD_FIELD);
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    const tooLarge = Boolean(file && file.size > MEDIA_LIMITS.maxUploadBytes);
    setLocalError(tooLarge ? TOO_LARGE : null);
    return !tooLarge;
  };
  return (
    <OperationForm form={form} operation="enviar" check={check}>
      <input type="hidden" name="corte" value={haircutId} />
      <input type="hidden" name="tipo" value={KIND_TO_FORM[kind]} />
      <Field
        label="Foto"
        name={UPLOAD_FIELD}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        required
        error={localError ?? fieldError(form.state, UPLOAD_FIELD)}
        className="py-2 file:mr-3 file:min-h-9 file:rounded-ui file:border file:border-foreground file:bg-background file:px-3 file:font-semibold file:text-foreground"
        hint={`JPEG, PNG ou WebP, até 8 MB e com pelo menos ${MEDIA_LIMITS.photo.minSide} px no menor lado. A localização e outros dados da foto são removidos no envio.${replacingDemo ? " Hoje esta vaga mostra uma ilustração de demonstração." : ""}`}
      />
      <Field
        label="Texto alternativo"
        name="alt"
        maxLength={MEDIA_LIMITS.altMax}
        autoComplete="off"
        required
        error={fieldError(form.state, "alt")}
        hint="Descreva o corte para quem não pode ver a imagem, por exemplo: degradê baixo visto de lado. Não escreva nome, telefone nem e-mail do cliente: este texto é público."
      />
      <div>
        <Button type="submit" size="lg" pending={form.pending} pendingLabel="Enviando…">
          Enviar foto
        </Button>
      </div>
    </OperationForm>
  );
}

/** The owner's declaration (A06): short reference to the signed term, never the client's data. */
export function ConsentForm({ form, mediaId }: { form: SlotForm; mediaId: string }) {
  const confirmError = fieldError(form.state, "confirmacao");
  const errorId = useId();
  return (
    <OperationForm form={form} operation="autorizar">
      <input type="hidden" name="foto" value={mediaId} />
      <Field
        label="Referência do termo de autorização"
        name="referencia"
        maxLength={MEDIA_LIMITS.referenceMax}
        autoComplete="off"
        required
        error={fieldError(form.state, "referencia")}
        hint="Não escreva nome, telefone, e-mail nem documento do cliente. Exemplo: termo em papel nº 12."
      />
      <div className="flex flex-col gap-1.5">
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input type="checkbox" name="confirmacao" value="sim" required aria-invalid={confirmError ? true : undefined} aria-describedby={confirmError ? errorId : undefined} className="mt-0.5 size-6 shrink-0 accent-primary" />
          <span>Confirmo que o cliente autorizou o uso desta foto na vitrine desta barbearia</span>
        </label>
        {confirmError ? (
          <p id={errorId} className="text-sm font-medium">
            {confirmError}
          </p>
        ) : null}
      </div>
      <div>
        <Button type="submit" size="lg" pending={form.pending} pendingLabel="Registrando…">
          Registrar autorização
        </Button>
      </div>
    </OperationForm>
  );
}

export function PublishForm({ form, mediaId, haircutPublished }: { form: SlotForm; mediaId: string; haircutPublished: boolean }) {
  return (
    <OperationForm form={form} operation="publicar" className="flex flex-col gap-2">
      <input type="hidden" name="foto" value={mediaId} />
      {haircutPublished ? null : <p className="text-sm text-muted">O corte está em rascunho: a foto publicada aparece no site quando o corte for publicado.</p>}
      <div>
        <Button type="submit" size="lg" pending={form.pending} pendingLabel="Publicando…">
          Publicar foto
        </Button>
      </div>
    </OperationForm>
  );
}

export function UnpublishForm({ form, mediaId }: { form: SlotForm; mediaId: string }) {
  return (
    <OperationForm form={form} operation="retirar">
      <input type="hidden" name="foto" value={mediaId} />
      <div>
        <Button type="submit" size="lg" variant="secondary" pending={form.pending} pendingLabel="Retirando…">
          Retirar foto do site
        </Button>
      </div>
    </OperationForm>
  );
}

function Disclosure({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center rounded-ui font-medium underline underline-offset-4">{summary}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** Revoking deletes the public copy now; the private original stays until the photo is deleted (A06). */
export function RevokeForm({ form, mediaId, published }: { form: SlotForm; mediaId: string; published: boolean }) {
  return (
    <Disclosure summary="Revogar autorização">
      <OperationForm form={form} operation="revogar">
        <input type="hidden" name="foto" value={mediaId} />
        <p className="text-muted">
          {published ? "A foto sai do site na hora e a cópia pública é apagada. " : ""}O original continua guardado em privado, visível só para você, até você excluir a foto. Para publicar de novo, será preciso registrar uma nova autorização.
        </p>
        <Field label="Motivo" name="motivo" maxLength={MEDIA_LIMITS.revokeReasonMax} autoComplete="off" required error={fieldError(form.state, "motivo")} hint="Exemplo: o cliente pediu para retirar. Não escreva dados do cliente." />
        <div>
          <Button type="submit" size="lg" variant="secondary" pending={form.pending} pendingLabel="Revogando…">
            Revogar autorização
          </Button>
        </div>
      </OperationForm>
    </Disclosure>
  );
}

export function DeletePhotoForm({ form, mediaId }: { form: SlotForm; mediaId: string }) {
  return (
    <Disclosure summary="Excluir foto">
      <OperationForm form={form} operation="excluir">
        <input type="hidden" name="foto" value={mediaId} />
        <p className="text-muted">A foto é apagada do site e do armazenamento, inclusive o original. O registro da autorização continua no histórico. Não dá para desfazer.</p>
        <div>
          <Button type="submit" size="lg" variant="secondary" pending={form.pending} pendingLabel="Excluindo…">
            Excluir foto definitivamente
          </Button>
        </div>
      </OperationForm>
    </Disclosure>
  );
}
