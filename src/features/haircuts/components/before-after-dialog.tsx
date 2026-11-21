"use client";

import { useId, useRef, type MouseEvent } from "react";

import { buttonClasses } from "@/components/ui/button";

import type { PublicPhoto } from "../contracts";
import { HaircutImage } from "./haircut-image";

/**
 * "Ver antes e depois" on the native <dialog> opened with showModal(): the
 * browser makes the rest of the page inert, moves focus inside and closes on
 * Escape. Focus goes to "Fechar" on open and back to the opening button on
 * every close (button, Escape or backdrop click).
 */
export function BeforeAfterDialog({ name, before, after }: { name: string; before: PublicPhoto; after: PublicPhoto }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const open = () => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    close.current?.focus();
  };

  // A click whose target is the <dialog> itself landed on the backdrop.
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  };

  return (
    <>
      <div>
        <button ref={opener} type="button" aria-haspopup="dialog" onClick={open} className={buttonClasses("secondary")}>
          Ver antes e depois
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => opener.current?.focus()}
        onClick={onBackdrop}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-card border border-border bg-background p-0 text-foreground backdrop:bg-black/60"
      >
        <div className="flex flex-col gap-6 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-title font-semibold">
              Antes e depois: {name}
            </h2>
            <button ref={close} type="button" onClick={() => dialog.current?.close()} className={buttonClasses("secondary", "md", "shrink-0")}>
              Fechar
            </button>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            <HaircutImage photo={before} variant="pair" label="Antes" />
            <HaircutImage photo={after} variant="pair" label="Depois" />
          </div>
        </div>
      </dialog>
    </>
  );
}
