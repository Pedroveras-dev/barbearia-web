"use client";

import { useEffect, useRef, useState } from "react";

import { RazorMark } from "./razor-mark";

/**
 * "Corte encerrado" moment after "Finalizar corte" (Jp, 17/12/2026): the
 * razor sweeps in, a clean line is drawn, then the words. Closes itself after
 * a moment or on tap/Escape, and focus returns to the page. With reduced
 * motion it is shown still. The message is also a status for screen readers.
 */
export function CutDone() {
  const [open, setOpen] = useState(true);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    button.current?.focus();
    const timer = window.setTimeout(() => setOpen(false), 2600);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div data-cut-done className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/80 p-6" onClick={() => setOpen(false)}>
      <div role="status" className="flex w-full max-w-xs flex-col items-center gap-5 rounded-card bg-background px-6 py-8 text-center shadow-lg">
        <div className="relative flex h-20 w-full items-center justify-center overflow-hidden">
          <span data-cut-line aria-hidden="true" className="absolute inset-x-6 top-1/2 h-0.5 rounded-full bg-primary" />
          <span data-razor className="relative flex size-20 items-center justify-center rounded-card bg-primary text-on-primary">
            <RazorMark className="size-14" />
          </span>
        </div>
        <p data-cut-text className="text-2xl font-semibold">
          Corte encerrado
        </p>
        <button ref={button} type="button" onClick={() => setOpen(false)} className="min-h-14 w-full rounded-ui border border-foreground font-semibold">
          Continuar
        </button>
      </div>
    </div>
  );
}
