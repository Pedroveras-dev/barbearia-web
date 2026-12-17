"use client";

import { useId, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { ActionForm, useActionForm } from "@/features/auth/components/action-form";
import type { ActionResult } from "@/features/auth/contracts";

import { saveOpeningHoursAction, saveShopProfileAction } from "../owner-actions";

type Action = (state: ActionResult<{ redirectTo: string }>, form: FormData) => Promise<ActionResult<{ redirectTo: string }>>;
export type ProfileValues = { tagline: string; about: string; neighborhood: string; address: string; whatsapp: string; phone: string };
export type HoursValues = { days: { day: string; label: string; value: string }[]; threshold: string };

function Form({ action, submit, children }: { action: Action; submit: string; children: ReactNode }) {
  const { state, pending, formProps } = useActionForm(action);
  return (
    <ActionForm formProps={formProps} className="flex flex-col gap-4">
      {children}
      <div aria-live="polite">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>
      <div>
        <Button type="submit" size="lg" pending={pending} pendingLabel="Salvando…">
          {submit}
        </Button>
      </div>
    </ActionForm>
  );
}

/** Owner editor of the public page: text, contacts and opening hours. The server validates everything. */
export function ShopProfileEditor({ profile, hours }: { profile: ProfileValues; hours: HoursValues }) {
  const about = useId();
  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="dados-publicos" className="flex flex-col gap-4">
        <h2 id="dados-publicos" className="text-lead font-semibold">
          Textos e contatos
        </h2>
        <Form action={saveShopProfileAction} submit="Salvar textos e contatos">
          <TextField label="Frase de apresentação" name="frase" maxLength={120} defaultValue={profile.tagline} hint="Aparece embaixo do nome. Até 120 caracteres." />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={about} className="font-medium">
              Sobre a barbearia
            </label>
            <textarea id={about} name="sobre" maxLength={500} rows={4} defaultValue={profile.about} className="rounded-ui border border-muted bg-background px-3 py-2 text-base text-foreground" />
          </div>
          <TextField label="Bairro" name="bairro" maxLength={60} defaultValue={profile.neighborhood} />
          <TextField label="Endereço" name="endereco" maxLength={160} defaultValue={profile.address} hint="Uma linha, por exemplo: Rua X, 100 — Centro, Fortaleza – CE." />
          <TextField label="WhatsApp com DDD" name="whatsapp" type="tel" inputMode="tel" defaultValue={profile.whatsapp} hint="Os clientes chamam por este número. Deixe vazio para esconder." />
          <TextField label="Telefone com DDD" name="telefone" type="tel" inputMode="tel" defaultValue={profile.phone} hint="Opcional." />
        </Form>
      </section>
      <section aria-labelledby="horario" className="flex flex-col gap-4">
        <h2 id="horario" className="text-lead font-semibold">
          Horário de funcionamento e fila
        </h2>
        <p className="max-w-prose text-muted">Use 09:00-12:00, 13:00-18:00. Deixe vazio nos dias fechados. Fora desse horário, o site mostra a fila como fechada.</p>
        <Form action={saveOpeningHoursAction} submit="Salvar horário">
          {hours.days.map((d) => (
            <TextField key={d.day} label={d.label} name={`horas_${d.day}`} defaultValue={d.value} placeholder="Fechado" />
          ))}
          <TextField label="Fila cheia a partir de (minutos de espera)" name="limite" type="number" inputMode="numeric" min={1} max={720} required defaultValue={hours.threshold} />
        </Form>
      </section>
    </div>
  );
}
