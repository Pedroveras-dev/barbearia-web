"use server";

import { refresh } from "next/cache";

import { requireActionSession } from "@/features/auth";

import { formFields, parseHaircutCreate, parseHaircutDelete, parseHaircutStatus, parseHaircutUpdate } from "./panel-contracts";
import type { PanelActionResult } from "./panel-types";
import { BAD_REQUEST, navigate, parseFailure, unexpected } from "./server/action-support";
import { createHaircut, deleteHaircut, setHaircutStatus, updateHaircut } from "./server/admin";

type Result = PanelActionResult<{ message: string; redirectTo?: string }>;

/**
 * Haircut actions of the panel (owner only). Here: same origin, the Host's
 * shop and a valid session (requireActionSession), then a strict parse of the
 * form (shop, role, slug or time never come from it). The role, the shop and
 * the revision are re-checked inside the transaction (server/admin.ts).
 */
export async function createHaircutAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData);
  const parsed = raw ? parseHaircutCreate(raw) : null;
  if (!parsed) return BAD_REQUEST;
  if (!parsed.ok) return parseFailure(parsed);
  let id: string;
  try {
    const result = await createHaircut(session, parsed.value, new Date());
    if (!result.ok) return result;
    id = result.data.id;
  } catch (error) {
    return unexpected("vitrine", "criar corte", error);
  }
  return navigate(`/painel/cortes/${id}?aviso=criado`);
}

export async function updateHaircutAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData);
  const parsed = raw ? parseHaircutUpdate(raw) : null;
  if (!parsed) return BAD_REQUEST;
  if (!parsed.ok) return parseFailure(parsed);
  try {
    const result = await updateHaircut(session, parsed.value, new Date());
    if (!result.ok) return result;
  } catch (error) {
    return unexpected("vitrine", "editar corte", error);
  }
  refresh();
  return { ok: true, data: { message: "Alterações salvas." } };
}

/** "Publicar no site" / "Retirar da publicação" (back to draft). */
export async function setHaircutStatusAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData);
  const parsed = raw ? parseHaircutStatus(raw) : null;
  if (!parsed) return BAD_REQUEST;
  if (!parsed.ok) return parseFailure(parsed);
  try {
    const result = await setHaircutStatus(session, parsed.value, new Date());
    if (!result.ok) return result;
  } catch (error) {
    return unexpected("vitrine", "publicação do corte", error);
  }
  refresh();
  const message = parsed.value.status === "published" ? "Corte publicado no site." : "Corte retirado da publicação. Ele não aparece mais no site.";
  return { ok: true, data: { message } };
}

export async function deleteHaircutAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData);
  const parsed = raw ? parseHaircutDelete(raw) : null;
  if (!parsed) return BAD_REQUEST;
  if (!parsed.ok) return parseFailure(parsed);
  try {
    const result = await deleteHaircut(session, parsed.value, new Date());
    if (!result.ok) return result;
  } catch (error) {
    return unexpected("vitrine", "excluir corte", error);
  }
  return navigate("/painel/cortes?aviso=excluido");
}
