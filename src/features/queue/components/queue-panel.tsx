"use client";

import Link from "next/link";
import { useActionState, useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";

import { reportQueueAction } from "../actions";
import type { PanelQueueDto, QueueActionResult } from "../contracts";
import { describeUpdate } from "../format";
import { STATE_LABEL, stateDetail } from "./queue-labels";
import { usePanelQueue, type RefreshOutcome } from "./use-panel-queue";

type Feedback = { tone: "info" | "success" | "error"; text: string } | null;
type Acao = "salvar" | "sem-fila" | "pausar";

const DRAFT_KEY = "bw:fila:rascunho";
const DRAFT_MAX_AGE_MS = 2 * 60 * 60_000;
const SIGNED_OUT_TEXT = "Sua sessão terminou e nada foi salvo. Entre novamente: o valor digitado fica guardado nesta aba.";
const WAIT_ERROR = "Informe a espera em minutos inteiros, de 0 a 720.";

/**
 * The field starts with the saved wait only while it is still valid. After a
 * pause or once it expired it starts empty, so an old estimate is never
 * republished as if it had just been observed (it must be typed again).
 */
const draftOf = (data: PanelQueueDto) =>
  data.saved && !data.saved.paused && data.saved.waitMinutes !== null && data.view?.state !== "stale" ? String(data.saved.waitMinutes) : "";
const validWait = (value: string) => /^\d{1,3}$/.test(value.trim()) && Number(value) <= 720;
const clock = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" });

function storeDraft(value: string) {
  try {
    if (value.trim()) sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ espera: value.trim(), em: Date.now() }));
  } catch {}
}
function takeDraft(): string | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    sessionStorage.removeItem(DRAFT_KEY);
    const parsed = raw ? (JSON.parse(raw) as { espera?: unknown; em?: unknown }) : null;
    if (typeof parsed?.espera === "string" && typeof parsed.em === "number" && Date.now() - parsed.em < DRAFT_MAX_AGE_MS) return parsed.espera;
  } catch {}
  return null;
}

/**
 * Queue panel (owner and barber). The person reports a wait, "Sem fila" or a
 * pause; the public state is derived by the T07 rule on the server. Only a
 * confirmed save renews the information: opening, typing, polling, the
 * reminder or a dismissed message never do.
 */
export function QueuePanel({ initial }: { initial: PanelQueueDto }) {
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [offline, setOffline] = useState(false);
  const onBackground = useCallback((outcome: RefreshOutcome) => {
    setOffline(outcome.kind === "offline");
    if (outcome.kind === "signed_out") setSignedOut(true);
  }, []);
  const { data, nowMs, accept, refresh } = usePanelQueue(initial, onBackground);
  const [baseRevision, setBaseRevision] = useState(initial.revision);
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [invalid, setInvalid] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [pending, setPending] = useState<Acao | null>(null);
  const [noJsState, formAction] = useActionState<QueueActionResult, FormData>(reportQueueAction, null);
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const restored = takeDraft();
    if (restored === null) return;
    // Restoring a draft saved before the session ended (sessionStorage, this tab only).
    setDraft(restored); // eslint-disable-line react-hooks/set-state-in-effect
    setManualOpen(true);
    setFeedback({ tone: "info", text: `Recuperamos o valor que você digitou antes de a sessão terminar (${restored} min). Ele ainda não foi salvo: confira e salve.` });
  }, []);

  const paused = Boolean(data.saved?.paused);
  const changedElsewhere = pending === null && data.revision !== baseRevision;

  async function confirmAfterUncertainty(sentRevision: number) {
    setFeedback({ tone: "info", text: "Sem resposta do servidor. Conferindo se a atualização foi salva…" });
    const out = await refresh();
    if (out.kind === "signed_out") return signOut();
    if (out.kind !== "ok") {
      setOffline(true);
      return setFeedback({ tone: "error", text: "Sem conexão. Não dá para saber se a atualização foi salva; nada será reenviado sozinho. Quando a conexão voltar, a situação salva aparece aqui." });
    }
    if (out.data.revision === sentRevision) return setFeedback({ tone: "error", text: "A atualização não foi salva. Confira e tente de novo." });
    setBaseRevision(out.data.revision);
    setFeedback({ tone: "info", text: `A fila foi atualizada às ${clock(out.data.saved?.updatedAt ?? out.data.serverNow)}. Confira abaixo se é a informação que você enviou antes de salvar de novo.` });
  }

  function signOut() {
    storeDraft(draft);
    setSignedOut(true);
    setFeedback({ tone: "error", text: SIGNED_OUT_TEXT });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return; // repeated click while a save is in flight
    const acao = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value as Acao | undefined;
    if (!acao) return;
    if (acao === "salvar" && !validWait(draft)) {
      setInvalid(true);
      setFeedback({ tone: "error", text: WAIT_ERROR });
      fieldRef.current?.focus();
      return;
    }
    setInvalid(false);
    const form = new FormData(event.currentTarget);
    form.set("acao", acao);
    form.set("revisao", String(baseRevision));
    setPending(acao);
    setFeedback(null);
    try {
      const result = await reportQueueAction(null, form);
      if (result?.ok) {
        accept(result.data);
        setBaseRevision(result.data.revision);
        setDraft(draftOf(result.data));
        setSignedOut(false);
        const view = result.data.view;
        setFeedback({ tone: "success", text: `Salvo às ${clock(result.data.serverNow)}. No site: ${view ? STATE_LABEL[view.state] : "—"}.` });
      } else if (result?.error.code === "unauthenticated") {
        signOut();
      } else if (result?.error.code === "conflict") {
        const out = await refresh();
        if (out.kind === "ok") setBaseRevision(out.data.revision);
        setFeedback({ tone: "error", text: result.error.message });
      } else {
        setFeedback({ tone: "error", text: result?.error.message ?? "Não foi possível salvar." });
      }
    } catch {
      await confirmAfterUncertainty(baseRevision);
    } finally {
      setPending(null);
    }
  }

  if (!data.configured || !data.view) {
    return (
      <section aria-labelledby="fila-painel" className="flex flex-col gap-4">
        <h2 id="fila-painel" className="text-title font-semibold">Espera mostrada no site</h2>
        <Notice>A fila desta barbearia ainda não tem horário de funcionamento e limite de “fila cheia” configurados pela equipe da plataforma. Até lá, nada aparece no site e não é possível salvar.</Notice>
      </section>
    );
  }

  const view = data.view;
  const saved = data.saved;
  const shown = feedback ?? (noJsState && !noJsState.ok ? { tone: "error" as const, text: noJsState.error.message } : null);
  // With the agenda working, the site calculates the wait by itself: typing becomes the exception.
  const automatic = data.calculatedNow && !paused;
  const savedLine = automatic
    ? "Calculado pela fila de agora: vale a menor espera entre os profissionais. Muda sozinho a cada atendimento iniciado ou finalizado."
    : !saved
    ? "Nenhuma informação salva ainda."
    : `Última informação: ${saved.paused ? "pausa" : `${saved.waitMinutes} min`}, salva ${describeUpdate(saved.updatedAt, nowMs)}.`;

  const hint = automatic
    ? "O site só usa este valor quando nenhum profissional estiver no horário de trabalho. Ele vale por até 2 horas."
    : paused && data.calculatedNow
      ? "Atendimento pausado. Ao retomar, o site volta a calcular a espera pela fila. Este valor só aparece quando nenhum profissional estiver no horário de trabalho."
      : paused
        ? "Atendimento pausado. Para retomar, informe a espera de agora."
        : "Quanto tempo quem chega agora deve esperar. O site mostra este valor como foi informado, sem diminuir sozinho, por até 2 horas.";
  // "Salvar" stays the first submit button of the form: Enter in the field saves, never pauses.
  const typedWait = (
    <>
      <TextField
        ref={fieldRef}
        label={paused ? "Espera ao retomar (minutos)" : "Espera estimada agora (minutos)"}
        name="espera"
        inputMode="numeric"
        autoComplete="off"
        value={draft}
        onChange={(event) => { setDraft(event.target.value); setInvalid(false); }}
        aria-invalid={invalid || undefined}
        hint={hint}
      />
      <Button type="submit" name="acao" value="salvar" size="lg" pending={pending === "salvar"} pendingLabel="Salvando…" disabled={pending !== null}>
        {paused ? "Retomar com esta espera" : "Salvar espera"}
      </Button>
      <Button type="submit" name="acao" value="sem-fila" variant="secondary" size="lg" pending={pending === "sem-fila"} pendingLabel="Salvando…" disabled={pending !== null}>
        Sem fila agora
      </Button>
    </>
  );

  return (
    <section aria-labelledby="fila-painel" className="flex flex-col gap-5">
      <h2 id="fila-painel" className="text-title font-semibold">Espera mostrada no site</h2>

      {view.state === "stale" && view.reason === "expired" ? (
        <Notice tone="error">A informação venceu: tem mais de 2 horas. O site mostra “Desatualizado” até você informar a situação atual.</Notice>
      ) : data.reminderDue ? (
        <Notice>Confira a fila e atualize a informação. Ela vale por até 2 horas; depois o site mostra “Desatualizado”.</Notice>
      ) : null}
      {view.state === "stale" && view.reason === "never" ? <Notice>Ainda não há informação. Informe a espera para o site mostrar a fila.</Notice> : null}
      {view.state === "closed" ? <Notice>Fora do horário de funcionamento o site mostra “Fechado”. O que você salvar agora aparece quando abrir, se ainda tiver no máximo 2 horas.</Notice> : null}

      <div className="flex flex-col gap-1 rounded-card border border-border bg-surface p-5">
        <p className="text-sm text-muted">No site agora</p>
        <p className="text-lead font-semibold">
          {STATE_LABEL[view.state]}
          {view.waitMinutes !== undefined ? ` · cerca de ${view.waitMinutes} min` : ""}
        </p>
        {view.state !== "normal" && view.state !== "full" && !view.calculated ? <p className="text-muted">{stateDetail(view)}</p> : null}
        <p className="text-sm text-muted">{savedLine}</p>
      </div>

      {changedElsewhere ? (
        <div className="flex flex-col gap-3">
          <Notice>A fila foi atualizada em outra tela. Revise a situação acima antes de salvar.</Notice>
          <Button type="button" variant="secondary" size="lg" onClick={() => { setBaseRevision(data.revision); setDraft(draftOf(data)); setFeedback(null); }}>
            Usar a situação atual
          </Button>
        </div>
      ) : null}

      <form action={formAction} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <input type="hidden" name="revisao" value={baseRevision} />
        {automatic ? (
          <details open={manualOpen} onToggle={(event) => setManualOpen(event.currentTarget.open)}>
            <summary className="flex min-h-14 cursor-pointer items-center font-semibold underline underline-offset-4">Informar a espera à mão</summary>
            <div className="flex flex-col gap-4 pt-2">{typedWait}</div>
          </details>
        ) : (
          typedWait
        )}
        {!paused ? (
          <Button type="submit" name="acao" value="pausar" variant="secondary" size="lg" pending={pending === "pausar"} pendingLabel="Salvando…" disabled={pending !== null}>
            Pausar atendimento
          </Button>
        ) : null}
      </form>

      <div aria-live="polite" className="flex flex-col gap-3">
        {shown ? <Notice tone={shown.tone}>{shown.text}</Notice> : null}
        {offline && !shown ? <p className="text-sm text-muted">Sem conexão: a situação exibida pode não ser a mais recente.</p> : null}
        {signedOut ? (
          <Link href="/entrar" className="inline-flex min-h-11 items-center text-foreground underline underline-offset-4 hover:no-underline">
            Entrar novamente
          </Link>
        ) : null}
      </div>
    </section>
  );
}
