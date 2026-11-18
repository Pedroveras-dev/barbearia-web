"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";

import type { ActionResult } from "../contracts";

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; hint?: string };

/** Labeled input, 44 px minimum height; paste and password managers are never blocked. */
export function TextField({ label, hint, className, ...input }: TextFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={`min-h-11 rounded-md border border-muted bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${className ?? ""}`}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({
  children,
  pending,
  pendingLabel,
  tall,
}: {
  children: ReactNode;
  pending: boolean;
  pendingLabel: string;
  tall?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={pending}
      className={`${tall ? "min-h-14" : "min-h-11"} rounded-md bg-foreground px-4 font-semibold text-background disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

/** Error text announced by screen readers; ok results render nothing here. */
export function FormMessage({ state }: { state: ActionResult<unknown> }) {
  return (
    <p role="alert" aria-live="assertive" className="min-h-6 text-sm font-medium text-red-800">
      {state && !state.ok ? `⚠ ${state.error.message}` : ""}
    </p>
  );
}
