"use client";

import { startTransition, useActionState, useEffect } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import { connectPixAction, disconnectPixAction } from "../actions";

type Props = { configured: boolean; mode: "sandbox" | "live" | null; connectedAt: string | null; accountMode: string | null };

/** Only Mercado Pago's own consent page may be opened from here. */
const isProviderUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "auth.mercadopago.com";
  } catch {
    return false;
  }
};

/** Owner panel: connect or disconnect the shop's own Mercado Pago account (the platform never holds the money). */
export function PixConnection({ configured, mode, connectedAt, accountMode }: Props) {
  const [connectState, connect, connecting] = useActionState(connectPixAction, null);
  const [disconnectState, disconnectAction, disconnecting] = useActionState(disconnectPixAction, null);

  useEffect(() => {
    const target = connectState?.ok ? connectState.data.redirectTo : undefined;
    if (target && isProviderUrl(target)) window.location.assign(target);
  }, [connectState]);
  useEffect(() => {
    if (disconnectState?.ok) window.location.reload();
  }, [disconnectState]);

  const connected = connectedAt !== null && accountMode === mode;
  const submit = (action: (data: FormData) => void) => (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };

  return (
    <section aria-labelledby="pix" className="flex flex-col gap-4">
      <h2 id="pix" className="text-title font-semibold">
        Sinal por Pix
      </h2>
      {!configured ? (
        <Notice>O Pix ainda não foi ativado pela equipe da plataforma. Enquanto isso, as reservas são feitas sem sinal.</Notice>
      ) : connected ? (
        <>
          <Notice tone="success">
            Conta do Mercado Pago conectada em {new Date(connectedAt).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}
            {mode === "sandbox" ? " (modo de teste: nenhum dinheiro real é cobrado)" : ""}. O sinal cai direto na conta da barbearia.
          </Notice>
          <form onSubmit={submit(disconnectAction)}>
            <Button type="submit" variant="secondary" size="lg" pending={disconnecting} pendingLabel="Desconectando…">
              Desconectar conta
            </Button>
          </form>
        </>
      ) : (
        <>
          <p className="max-w-prose text-muted">
            Conecte a conta do Mercado Pago da barbearia para cobrar o sinal das reservas. O valor vai direto para a sua conta; a plataforma não recebe nem guarda o dinheiro.
          </p>
          <form onSubmit={submit(connect)}>
            <Button type="submit" size="lg" pending={connecting} pendingLabel="Abrindo o Mercado Pago…">
              Conectar Mercado Pago
            </Button>
          </form>
        </>
      )}
      {connectState && !connectState.ok ? <Notice tone="error">{connectState.error.message}</Notice> : null}
      {disconnectState && !disconnectState.ok ? <Notice tone="error">{disconnectState.error.message}</Notice> : null}
    </section>
  );
}
