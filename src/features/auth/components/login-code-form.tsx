"use client";

import { loginCodeAction } from "../actions";
import { ActionForm, useActionForm } from "./action-form";
import { FormMessage, SubmitButton, TextField } from "./form-parts";

/** Second step of the login: the 6-digit code of the app, or a recovery code. */
export function LoginCodeForm() {
  const { state, pending, formProps } = useActionForm(loginCodeAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      <TextField
        label="Código"
        name="codigo"
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        required
        hint="6 números do aplicativo autenticador. Sem o celular, use um código de recuperação."
      />
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingLabel="Conferindo…">
        Confirmar
      </SubmitButton>
    </ActionForm>
  );
}
