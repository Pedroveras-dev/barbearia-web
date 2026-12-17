"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";
import type { ActionResult } from "@/features/auth/contracts";

type Action = (state: ActionResult<{ redirectTo: string }>, form: FormData) => Promise<ActionResult<{ redirectTo: string }>>;

/** Owner setup form: the server validates everything; success reloads the panel with a notice. */
export function SetupForm({ action, submit, children, variant = "primary" }: { action: Action; submit: string; children: ReactNode; variant?: "primary" | "secondary" }) {
  const { state, pending, formProps } = useActionForm(action);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-3">
      {children}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <div>
        <Button type="submit" variant={variant} pending={pending} pendingLabel="Salvando…">
          {submit}
        </Button>
      </div>
    </ActionForm>
  );
}

export function SelectField({ label, name, options, defaultValue }: { label: string; name: string; options: { value: string; label: string }[]; defaultValue?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-medium">{label}</span>
      <select name={name} defaultValue={defaultValue} className="min-h-11 rounded-ui border border-muted bg-background px-3 text-base text-foreground">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
