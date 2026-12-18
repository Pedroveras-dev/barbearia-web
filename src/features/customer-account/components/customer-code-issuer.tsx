"use client";

import { startTransition, useActionState } from "react";

import { Notice } from "@/components/ui/notice";
import { FormMessage, SubmitButton, TextField } from "@/features/auth/components/form-parts";

import { issueCustomerCodeAction } from "../actions";
import type { IssuedCode } from "../contracts";

/** Owner panel: a code for the customer who forgot the password (read it to them; never sent by the system). */
export function CustomerCodeIssuer() {
  const [state, action, pending] = useActionState<IssuedCode, FormData>(issueCustomerCodeAction, null);
  return (
    <form
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <TextField label="Telefone do cliente" name="telefone" type="tel" inputMode="tel" autoComplete="off" required />
      <FormMessage state={state && !state.ok ? state : null} />
      <div aria-live="polite">
        {state?.ok ? (
          <Notice tone="success">
            Código para {state.data.phone}: <strong className="tabular-nums tracking-widest">{state.data.code}</strong>. Vale por 15 minutos e uma única vez. Passe ao cliente pessoalmente ou por telefone.
          </Notice>
        ) : null}
      </div>
      <SubmitButton pending={pending} pendingLabel="Gerando…" tall>
        Gerar código
      </SubmitButton>
    </form>
  );
}
