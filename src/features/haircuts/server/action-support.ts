import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { logger } from "@/lib/logger";

import type { Parsed } from "../panel-contracts";

type Fail = { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

export const BAD_REQUEST: Fail = { ok: false, error: { code: "bad_request", message: "Não foi possível concluir. Recarregue a página e tente de novo." } };
export const UNAVAILABLE: Fail = { ok: false, error: { code: "unavailable", message: "Não foi possível concluir agora. Nada foi alterado; tente de novo." } };
const INVALID_MESSAGE = "Confira os campos destacados e tente de novo.";

/** A form that did not parse: a bad request, or per-field messages for the form. */
export function parseFailure(parsed: Exclude<Parsed<unknown>, { ok: true }>): Fail {
  if (parsed.kind === "bad_request") return BAD_REQUEST;
  return { ok: false, error: { code: "invalid_input", message: INVALID_MESSAGE, fields: parsed.fields } };
}

export function fieldFailure(fields: Record<string, string>): Fail {
  return { ok: false, error: { code: "invalid_input", message: INVALID_MESSAGE, fields } };
}

/**
 * Ends an action that changes the page. Without JavaScript (native POST) a 303
 * is sent. With JavaScript, an action's redirect is rendered without passing
 * through the proxy rewrite and lands on the 404 page (D-T20, Next 16.4.6), so
 * the client navigates to `redirectTo` itself.
 */
export async function navigate(target: string): Promise<{ ok: true; data: { message: string; redirectTo: string } }> {
  if ((await headers()).has("next-action")) return { ok: true, data: { message: "", redirectTo: target } };
  redirect(target);
}

/** Unexpected failure: logged by name only (no form values), answered with a generic message. */
export function unexpected(area: string, action: string, error: unknown): Fail {
  logger.error({ area, acao: action, erro: error instanceof Error ? error.name : "desconhecido" }, "falha numa ação do painel");
  return UNAVAILABLE;
}
