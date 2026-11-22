"use client";

import Image from "next/image";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Monogram } from "@/components/ui/monogram";
import { Notice } from "@/components/ui/notice";
import { MEDIA_LIMITS } from "@/server/media/contract";

import { removeLogoAction, uploadLogoAction } from "../actions";

type State = Awaited<ReturnType<typeof uploadLogoAction>>;
type Logo = { url: string; width: number; height: number } | null;
const TOO_LARGE = "A imagem passa de 8 MB. Reduza o tamanho e tente de novo.";

/**
 * Owner-only logo of the shop (public, no client consent). Hiding it from
 * barbers is cosmetic: the media service re-checks the owner. Works without
 * JavaScript; with it, a file over 8 MB is refused before sending.
 */
export function LogoManager({ logo, monogram }: { logo: Logo; monogram: string }) {
  const [upload, uploadAction, uploading] = useActionState<State, FormData>(uploadLogoAction, null);
  const [removal, removeAction, removing] = useActionState<State, FormData>(removeLogoAction, null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastKind, setLastKind] = useState<"upload" | "remove" | null>(null);
  const fieldId = useId();
  const uploadForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (upload?.ok) uploadForm.current?.reset(); // a sent file is not offered again
  }, [upload]);
  const last = lastKind === "upload" ? upload : lastKind === "remove" ? removal : (removal ?? upload);
  const shown = localError ? { ok: false as const, message: localError } : last ? { ok: last.ok, message: last.ok ? last.data.message : last.error.message } : null;

  const onUpload = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (uploading) return;
    const file = (event.currentTarget.elements.namedItem("arquivo") as HTMLInputElement | null)?.files?.[0];
    if (file && file.size > MEDIA_LIMITS.maxUploadBytes) return setLocalError(TOO_LARGE);
    setLocalError(null);
    setLastKind("upload");
    const data = new FormData(event.currentTarget);
    startTransition(() => uploadAction(data));
  };
  const onRemove = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (removing) return;
    setLocalError(null);
    setLastKind("remove");
    const data = new FormData(event.currentTarget);
    startTransition(() => removeAction(data));
  };

  return (
    <section aria-labelledby="logo" className="flex flex-col gap-4">
      <h2 id="logo" className="text-title font-semibold">
        Logo
      </h2>
      <div className="flex items-center gap-4 rounded-card border border-border bg-surface p-5">
        {logo ? (
          <Image src={logo.url} alt="Logo atual da barbearia" width={logo.width} height={logo.height} unoptimized className="size-16 shrink-0 rounded-card border border-border bg-background object-contain" />
        ) : (
          <Monogram text={monogram} />
        )}
        <p className="text-muted">{logo ? "Esta logo aparece no cabeçalho do site e do painel." : "Sem logo: o cabeçalho mostra as iniciais da barbearia."}</p>
      </div>
      <div aria-live="polite">{shown ? <Notice tone={shown.ok ? "success" : "error"}>{shown.message}</Notice> : null}</div>
      <form ref={uploadForm} action={uploadAction} onSubmit={onUpload} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fieldId} className="font-medium">
            {logo ? "Trocar a logo" : "Enviar uma logo"}
          </label>
          <input
            id={fieldId}
            name="arquivo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            aria-describedby={`${fieldId}-hint`}
            className="min-h-11 rounded-ui border border-muted bg-background px-3 py-2 text-base file:mr-3 file:min-h-9 file:rounded-ui file:border file:border-foreground file:bg-background file:px-3 file:font-semibold file:text-foreground"
          />
          <p id={`${fieldId}-hint`} className="text-sm text-muted">
            JPEG, PNG ou WebP, até 8 MB, com pelo menos {MEDIA_LIMITS.logo.minSide} px no menor lado. A imagem é reduzida para até {MEDIA_LIMITS.logo.maxSide} px e a transparência é mantida.
          </p>
        </div>
        <div>
          <Button type="submit" size="lg" pending={uploading} pendingLabel="Enviando…">
            {logo ? "Trocar logo" : "Enviar logo"}
          </Button>
        </div>
      </form>
      {logo ? (
        <details>
          <summary className="min-h-11 cursor-pointer content-center rounded-ui font-medium underline underline-offset-4">Remover a logo</summary>
          <form action={removeAction} onSubmit={onRemove} noValidate className="mt-3 flex flex-col gap-3">
            <p className="text-muted">O cabeçalho volta a mostrar as iniciais da barbearia.</p>
            <div>
              <Button type="submit" size="lg" variant="secondary" pending={removing} pendingLabel="Removendo…">
                Remover logo
              </Button>
            </div>
          </form>
        </details>
      ) : null}
    </section>
  );
}
