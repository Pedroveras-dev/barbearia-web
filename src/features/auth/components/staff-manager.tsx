"use client";

import { barberResetAction, createBarberAction, deactivateAction, revokeSessionsAction } from "../actions";
import type { ActionResult } from "../contracts";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import { ActionForm, useActionForm } from "./action-form";
import { FormMessage, SubmitButton, TextField } from "./form-parts";

export type StaffRow = { id: string; username: string; role: "owner" | "barber"; active: boolean; hasPassword: boolean };
type IssuedCode = ActionResult<{ username: string; code: string; expiresAt: string }>;

/** Owner-only UI. Hiding it from barbers is cosmetic: every action is authorized on the server. */
export function StaffManager({ members, currentUserId }: { members: StaffRow[]; currentUserId: string }) {
  const { state: created, pending, formProps } = useActionForm(createBarberAction);
  return (
    <section aria-labelledby="equipe" className="flex flex-col gap-4">
      <h2 id="equipe" className="text-title font-semibold">
        Quem entra no painel
      </h2>
      <ul className="flex flex-col gap-3">
        {members.map((member) => (
          <MemberRow key={member.id} member={member} isSelf={member.id === currentUserId} />
        ))}
      </ul>
      <ActionForm formProps={formProps} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
        <h3 className="font-semibold">Adicionar barbeiro</h3>
        <TextField label="Usuário do barbeiro" name="usuario" autoCapitalize="none" spellCheck={false} autoComplete="off" required />
        <FormMessage state={created} />
        <IssuedCodeBox state={created} />
        <SubmitButton pending={pending} pendingLabel="Criando…" tall>
          Criar acesso
        </SubmitButton>
      </ActionForm>
    </section>
  );
}

function MemberRow({ member, isSelf }: { member: StaffRow; isSelf: boolean }) {
  const deactivate = useActionForm(deactivateAction);
  const revoke = useActionForm(revokeSessionsAction);
  const reset = useActionForm(barberResetAction);
  const deactivated = deactivate.state;
  const revoked = revoke.state;
  const role = member.role === "owner" ? "Dono" : "Barbeiro";
  const status = !member.active ? "desativado" : member.hasPassword ? "ativo" : "aguardando senha";

  return (
    <li className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <p>
        <strong>{member.username}</strong> — {role} ({status}){isSelf ? " · você" : ""}
      </p>
      {/* Owners administer barbers only; owner accounts stay with the platform team. */}
      {member.active && member.role === "barber" ? (
        <div className="flex flex-wrap gap-2">
          <ActionButton form={revoke} userId={member.id} label="Encerrar sessões" />
          <ActionButton form={reset} userId={member.id} label="Gerar novo código" />
          <ActionButton form={deactivate} userId={member.id} label="Desativar" />
        </div>
      ) : null}
      {revoked?.ok ? <Notice tone="success">Sessões encerradas.</Notice> : null}
      <FormMessage state={deactivated ?? revoked ?? reset.state} />
      <IssuedCodeBox state={reset.state} />
    </li>
  );
}

function ActionButton({ form, userId, label }: { form: ReturnType<typeof useActionForm>; userId: string; label: string }) {
  return (
    <ActionForm formProps={form.formProps}>
      <input type="hidden" name="usuarioId" value={userId} />
      <Button type="submit" variant="secondary" size="lg" pending={form.pending} pendingLabel="Aguarde…">
        {label}
      </Button>
    </ActionForm>
  );
}

/** The one-time code is shown once, only in this response, and is never stored in plain text. */
function IssuedCodeBox({ state }: { state: IssuedCode }) {
  if (!state?.ok) return null;
  return (
    <div role="status" className="flex flex-col gap-1 rounded-ui border-l-4 border-success bg-background p-3">
      <p>
        Código para <strong>{state.data.username}</strong> definir a senha (válido até {state.data.expiresAt}):
      </p>
      <code className="break-all text-lg">{state.data.code}</code>
      <p className="text-sm text-muted">Mostrado só agora. Entregue pessoalmente; o acesso é em /definir-senha.</p>
    </div>
  );
}
