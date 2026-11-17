"use client";

import { loginAction } from "../actions";
import { ActionForm, useActionForm } from "./action-form";
import { FormMessage, SubmitButton, TextField } from "./form-parts";

export function LoginForm() {
  const { state, pending, formProps } = useActionForm(loginAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      <TextField label="Usuário" name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      <TextField label="Senha" name="senha" type="password" autoComplete="current-password" required />
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingLabel="Entrando…">
        Entrar
      </SubmitButton>
    </ActionForm>
  );
}
