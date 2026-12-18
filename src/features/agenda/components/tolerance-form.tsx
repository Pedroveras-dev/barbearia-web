"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { WheelPicker } from "@/components/ui/wheel-picker";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";

import { saveToleranceAction } from "../tolerance-actions";

const label = (m: number) => (m === 0 ? "Sem espera" : `${m} min`);

/** Slide to the minutes and save (Jp, 17/12/2026: no typing for the barber). */
export function ToleranceForm({ current, choices }: { current: number; choices: number[] }) {
  const { state, pending, formProps } = useActionForm(saveToleranceAction);
  const options = choices.map((m) => ({ value: String(m), label: label(m) }));
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-6">
      <WheelPicker name="minutos" legend="Esperar o cliente por" options={options} defaultValue={String(current)} hint="Depois desse tempo, o botão “Cliente ausente” fica liberado." />
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <Button type="submit" size="lg" pending={pending} pendingLabel="Salvando…">
        Salvar tolerância
      </Button>
    </ActionForm>
  );
}
