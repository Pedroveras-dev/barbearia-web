"use client";

import { setPasswordAction } from "../actions";
import { ActionForm, useActionForm } from "./action-form";
import { FormMessage, SubmitButton, TextField } from "./form-parts";

export function SetPasswordForm() {
  const { state, pending, formProps } = useActionForm(setPasswordAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      <TextField
        label="Código recebido"
        name="codigo"
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        hint="Código de uso único, válido por 15 minutos."
        required
      />
      <TextField
        label="Nova senha"
        name="senha"
        type="password"
        autoComplete="new-password"
        hint="Pelo menos 15 caracteres. Uma frase com espaços é fácil de lembrar. Pode usar gerenciador de senhas."
        required
      />
      <TextField label="Repita a nova senha" name="confirmacao" type="password" autoComplete="new-password" required />
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingLabel="Salvando…">
        Definir senha
      </SubmitButton>
    </ActionForm>
  );
}
