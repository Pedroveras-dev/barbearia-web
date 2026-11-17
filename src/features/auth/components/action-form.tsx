"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";

import type { ActionResult } from "../contracts";

type Action<T> = (state: ActionResult<T>, formData: FormData) => Promise<ActionResult<T>>;

/**
 * Form bound to a Server Action that (1) still works without JavaScript via
 * the native POST, (2) keeps what the user typed when the server answers with
 * an error (no automatic reset) and (3) follows `redirectTo` with a full
 * navigation through the proxy.
 */
export function useActionForm<T>(action: Action<T>) {
  const [state, formAction, pending] = useActionState<ActionResult<T>, FormData>(action, null);
  const lastForm = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!state?.ok) return;
    const target = (state.data as { redirectTo?: unknown } | undefined)?.redirectTo;
    if (typeof target === "string" && target.startsWith("/") && !target.startsWith("//")) window.location.assign(target);
    else lastForm.current?.reset(); // success without navigation: clear the inputs
  }, [state]);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    lastForm.current = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };

  return { state, pending, formProps: { action: formAction, onSubmit } };
}

export function ActionForm({ formProps, className, children }: { formProps: ReturnType<typeof useActionForm>["formProps"]; className?: string; children: ReactNode }) {
  return (
    <form {...formProps} className={className} noValidate>
      {children}
    </form>
  );
}
