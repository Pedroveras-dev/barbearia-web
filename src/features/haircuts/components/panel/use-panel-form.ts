"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";

import type { PanelActionResult } from "../../panel-types";

type Data = { message: string; redirectTo?: string };
type Action = (state: PanelActionResult<Data>, formData: FormData) => Promise<PanelActionResult<Data>>;

/**
 * Panel form bound to a Server Action: (1) works without JavaScript through
 * the native POST, (2) keeps what was typed when the server answers with an
 * error, (3) follows `redirectTo` with a full navigation through the proxy
 * (D-T20) and (4) lets a form refuse to send (`beforeSubmit`, e.g. a file
 * larger than the limit) without a round trip.
 */
export function usePanelForm(action: Action, options: { resetOnSuccess?: boolean } = {}) {
  const [state, formAction, pending] = useActionState<PanelActionResult<Data>, FormData>(action, null);
  const lastForm = useRef<HTMLFormElement | null>(null);
  const resetOnSuccess = options.resetOnSuccess ?? true;

  useEffect(() => {
    if (state && !state.ok && state.error.fields) {
      // Point the person at the first field to fix (keyboard and screen reader users included).
      lastForm.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!state?.ok) return;
    const target = state.data.redirectTo;
    if (typeof target === "string" && target.startsWith("/") && !target.startsWith("//")) window.location.assign(target);
    else if (resetOnSuccess) lastForm.current?.reset();
  }, [state, resetOnSuccess]);

  const submit = (event: FormEvent<HTMLFormElement>, beforeSubmit?: (form: HTMLFormElement) => boolean) => {
    event.preventDefault();
    if (pending) return;
    if (beforeSubmit && !beforeSubmit(event.currentTarget)) return;
    lastForm.current = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };

  return { state, pending, formAction, submit };
}

/** Per-field message of the last answer, if any. */
export function fieldError(state: PanelActionResult<unknown>, field: string): string | undefined {
  return state && !state.ok ? state.error.fields?.[field] : undefined;
}
