"use client";

import { useActionState, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import type { SecondFactorState } from "@/server/auth/second-factor";
import { confirmSecondFactorAction, disableSecondFactorAction, startSecondFactorAction, type EnrollmentStep } from "../second-factor-actions";
import { ActionForm, useActionForm } from "./action-form";
import { FormMessage, SubmitButton, TextField } from "./form-parts";

/**
 * Owner's two-step verification: generate a key, read it in the app, confirm
 * with a code, keep the recovery codes (shown once). Turning it off asks for a code.
 */
export function SecondFactorManager({ initial }: { initial: SecondFactorState }) {
  const [step, setStep] = useState<EnrollmentStep | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();
  const confirm = useActionForm(confirmSecondFactorAction);
  const [disabled, disableAction, disabling] = useActionState(disableSecondFactorAction, null);

  if (initial === "unavailable") return <Notice>A verificação em duas etapas ainda não foi configurada no servidor. Fale com a equipe.</Notice>;

  const codes = confirm.state?.ok && confirm.state.data.step === "codes" ? confirm.state.data.recoveryCodes : null;
  if (codes) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success">Verificação em duas etapas ligada. A partir de agora o painel pede o código do aplicativo.</Notice>
        <p className="max-w-prose">
          Guarde estes <strong>códigos de recuperação</strong> em lugar seguro, fora do celular. Cada um funciona uma vez, se você perder o celular. Eles não aparecem de novo.
        </p>
        <ul className="grid max-w-sm grid-cols-2 gap-2 font-mono" aria-label="Códigos de recuperação">
          {codes.map((c) => (
            <li key={c} className="rounded-ui border border-border px-3 py-2">
              {c}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (initial === "on") {
    if (disabled?.ok) return <Notice tone="success">Verificação em duas etapas desligada.</Notice>;
    return (
      <form action={disableAction} className="flex flex-col gap-4">
        <p className="max-w-prose">Está ligada. Para desligar, confirme com um código do aplicativo ou de recuperação.</p>
        <TextField label="Código" name="codigo" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} required />
        <FormMessage state={disabled} />
        <div>
          <Button type="submit" variant="secondary" size="lg" pending={disabling} pendingLabel="Desligando…">
            Desligar
          </Button>
        </div>
      </form>
    );
  }

  const start = () =>
    startTransition(async () => {
      const result = await startSecondFactorAction();
      if (result?.ok) setStep(result.data);
      else setStartError(result?.error.message ?? "Não foi possível começar. Tente de novo.");
    });

  if (step?.step !== "scan") {
    return (
      <div className="flex flex-col gap-4">
        <p className="max-w-prose">Protege o painel mesmo se alguém descobrir sua senha: além dela, o login pede um código que muda a cada 30 segundos no seu celular.</p>
        {startError ? <Notice tone="error">{startError}</Notice> : null}
        <div>
          <Button type="button" size="lg" onClick={start} pending={starting} pendingLabel="Gerando chave…">
            Ligar verificação em duas etapas
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex max-w-prose list-decimal flex-col gap-2 pl-5">
        <li>Abra um aplicativo autenticador no celular (por exemplo Google Authenticator, Microsoft Authenticator ou 2FAS).</li>
        <li>
          Escolha adicionar conta digitando a chave e copie esta chave:
          <code className="mt-2 block break-all rounded-ui border border-border px-3 py-2 font-mono">{step.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
        </li>
        <li>
          No celular, também dá para tocar em{" "}
          <a href={step.uri} className="underline underline-offset-4">
            abrir no aplicativo
          </a>
          .
        </li>
        <li>Digite abaixo o código de 6 números que o aplicativo mostrar.</li>
      </ol>
      <ActionForm formProps={confirm.formProps} className="flex flex-col gap-4">
        <TextField label="Código do aplicativo" name="codigo" inputMode="numeric" autoComplete="one-time-code" required />
        <FormMessage state={confirm.state} />
        <SubmitButton pending={confirm.pending} pendingLabel="Conferindo…">
          Confirmar e ligar
        </SubmitButton>
      </ActionForm>
    </div>
  );
}
