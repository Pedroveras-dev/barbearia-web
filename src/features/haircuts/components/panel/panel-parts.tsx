"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { Notice } from "@/components/ui/notice";

import type { PanelActionResult } from "../../panel-types";

/**
 * The region exists before any answer, so assistive technology announces the
 * message when it appears. Errors are role="alert" and successes
 * role="status" (Notice); text and icon, never color alone.
 */
export function ActionMessage({ state }: { state: PanelActionResult<{ message: string }> }) {
  const message = state ? (state.ok ? state.data.message : state.error.message) : "";
  return <div aria-live="polite">{state && message ? <Notice tone={state.ok ? "success" : "error"}>{message}</Notice> : null}</div>;
}

type FieldProps = { label: string; name: string; hint?: ReactNode; error?: string };

/** Labeled input with hint and error tied by aria-describedby; 44 px minimum height. */
export function Field({ label, hint, error, className, ...input }: FieldProps & ComponentProps<"input">) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={`min-h-11 rounded-ui border border-muted bg-background px-3 text-base text-foreground aria-invalid:border-2 aria-invalid:border-danger ${className ?? ""}`}
        {...input}
      />
    </FieldShell>
  );
}

export function TextArea({ label, hint, error, ...input }: FieldProps & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className="min-h-24 rounded-ui border border-muted bg-background px-3 py-2 text-base text-foreground aria-invalid:border-2 aria-invalid:border-danger"
        {...input}
      />
    </FieldShell>
  );
}

function describedBy(id: string, hint: ReactNode, error: string | undefined): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

function FieldShell({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-medium text-foreground">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-danger" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M12 7.5v5.5M12 16.5h.01" />
          </svg>
          {error}
        </p>
      ) : null}
    </div>
  );
}
