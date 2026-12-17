"use client";

import { useId, useState } from "react";

import { Button } from "./button";

/**
 * A link to send to someone: visible, selectable, with a copy button. Without
 * the clipboard (old browser, no permission) the text stays selectable and the
 * button says so, never pretending it copied.
 */
export function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        <input id={id} readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="min-h-11 min-w-0 flex-1 rounded-ui border border-muted bg-background px-3 font-mono text-sm" />
        <Button type="button" variant="secondary" onClick={copy}>
          {status === "copied" ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <p aria-live="polite" className="text-sm text-muted">
        {status === "copied" ? "Link copiado." : status === "failed" ? "Não deu para copiar automaticamente: toque no campo e copie." : ""}
      </p>
    </div>
  );
}
