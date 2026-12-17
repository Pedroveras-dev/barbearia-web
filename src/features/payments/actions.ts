"use server";

import { requireActionSession } from "@/features/auth";
import { disconnect, startConnection } from "@/server/payments/connection";

type Result = { ok: true; data: { redirectTo?: string } } | { ok: false; error: { code: string; message: string } } | null;

/** Owner only: sends the owner to Mercado Pago's consent screen (external URL, followed by the client). */
export async function connectPixAction(): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const started = await startConnection(session, new Date());
  if (!started.ok) {
    const message = started.error === "not_configured" ? "O Pix ainda não foi configurado pela equipe da plataforma." : "Somente o dono pode conectar a conta de recebimento.";
    return { ok: false, error: { code: started.error, message } };
  }
  return { ok: true, data: { redirectTo: started.url } };
}

export async function disconnectPixAction(): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const done = await disconnect(session, new Date());
  return done ? { ok: true, data: {} } : { ok: false, error: { code: "forbidden", message: "Nada foi alterado: só o dono desconecta, e só uma conta conectada." } };
}
