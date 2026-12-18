"use client";

import Link from "next/link";

import { ActionForm, useActionForm } from "@/features/auth/components/action-form";
import { FormMessage, SubmitButton, TextField } from "@/features/auth/components/form-parts";

import { customerLoginAction, customerRegisterAction, customerResetAction } from "../actions";
import type { ReturnTo } from "../contracts";

const PASSWORD_HINT = "Pelo menos 8 caracteres. Não use o seu telefone.";

function PhoneField() {
  return <TextField label="Telefone com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(85) 99999-9999" required />;
}

export function CustomerLoginForm({ returnTo }: { returnTo: ReturnTo }) {
  const { state, pending, formProps } = useActionForm(customerLoginAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      <input type="hidden" name="volta" value={returnTo} />
      <PhoneField />
      <TextField label="Senha" name="senha" type="password" autoComplete="current-password" required />
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingLabel="Entrando…" tall>
        Entrar
      </SubmitButton>
      <p className="flex flex-col gap-1">
        <Link href={`/cliente/criar-conta?volta=${encodeURIComponent(returnTo)}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          Criar conta
        </Link>
        <Link href="/cliente/nova-senha" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Esqueci a senha
        </Link>
      </p>
    </ActionForm>
  );
}

export function CustomerRegisterForm({ returnTo }: { returnTo: ReturnTo }) {
  const { state, pending, formProps } = useActionForm(customerRegisterAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      <input type="hidden" name="volta" value={returnTo} />
      <TextField label="Seu nome" name="nome" autoComplete="name" maxLength={80} required />
      <PhoneField />
      <TextField label="Crie uma senha" name="senha" type="password" autoComplete="new-password" hint={PASSWORD_HINT} required />
      <TextField label="Repita a senha" name="confirmacao" type="password" autoComplete="new-password" required />
      <p className="text-sm text-muted">Seu nome e telefone ficam só com esta barbearia, para as suas reservas.</p>
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingLabel="Criando…" tall>
        Criar conta
      </SubmitButton>
      <Link href={`/cliente/entrar?volta=${encodeURIComponent(returnTo)}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
        Já tenho conta
      </Link>
    </ActionForm>
  );
}

export function CustomerResetForm() {
  const { state, pending, formProps } = useActionForm(customerResetAction);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      <PhoneField />
      <TextField label="Código da barbearia" name="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={12} hint="8 números. Vale por 15 minutos." required />
      <TextField label="Nova senha" name="senha" type="password" autoComplete="new-password" hint={PASSWORD_HINT} required />
      <TextField label="Repita a nova senha" name="confirmacao" type="password" autoComplete="new-password" required />
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingLabel="Salvando…" tall>
        Salvar nova senha
      </SubmitButton>
    </ActionForm>
  );
}
