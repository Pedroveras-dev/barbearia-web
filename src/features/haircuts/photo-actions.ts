"use server";

import { refresh } from "next/cache";

import { requireActionSession } from "@/features/auth";
import type { AuthSession } from "@/server/auth/types";
import { MEDIA_MESSAGES, mediaService, type MediaErrorCode, type MediaResult } from "@/server/media";

import { checkUploadFile, formFields, UPLOAD_FIELD, parsePhotoConsent, parsePhotoRevoke, parsePhotoTarget, parsePhotoUpload } from "./panel-contracts";
import type { PanelActionResult } from "./panel-types";
import { BAD_REQUEST, fieldFailure, parseFailure, unexpected } from "./server/action-support";

type Result = PanelActionResult;
const OPERATIONS = ["enviar", "autorizar", "publicar", "retirar", "revogar", "excluir"] as const;
type Operation = (typeof OPERATIONS)[number];

const FILE_MESSAGE = "Escolha uma foto JPEG, PNG ou WebP de até 8 MB.";
const REFERENCE_REFUSED = "Use só uma referência curta ao termo, sem telefone, e-mail ou documento do cliente (sequências longas de números e @ são recusadas).";

const SUCCESS: Record<Operation, string> = {
  enviar: "Foto enviada. Ela não aparece no site até você registrar a autorização do cliente e publicar.",
  autorizar: "Autorização registrada. A foto ainda não está no site: publique quando quiser.",
  publicar: "Foto publicada na vitrine.",
  retirar: "Foto retirada do site. A autorização e o original continuam guardados.",
  revogar: "Autorização revogada. A cópia pública foi apagada; o original fica guardado em privado até você excluir a foto.",
  excluir: "Foto excluída.",
};

/**
 * Every operation on one photo slot of the panel goes through this action
 * (one form per operation, field `operacao`), so the slot keeps a single
 * message region while its forms change. Origin, the Host's shop and the
 * session are checked here; the media service re-checks the active owner and
 * the photo's shop inside its transaction and audits it.
 */
export async function photoSlotAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData, UPLOAD_FIELD);
  const operation = raw?.operacao;
  if (!raw || !isOperation(operation)) return BAD_REQUEST;
  const fields = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "operacao"));
  if (operation !== "enviar" && formData.has(UPLOAD_FIELD)) return BAD_REQUEST;

  let result: Result;
  try {
    result = await run(operation, session, fields, formData.get(UPLOAD_FIELD));
  } catch (error) {
    return unexpected("midia", operation, error);
  }
  if (result?.ok) refresh();
  return result;
}

async function run(operation: Operation, session: AuthSession, fields: Record<string, string>, file: FormDataEntryValue | null): Promise<Result> {
  const now = new Date();
  switch (operation) {
    case "enviar": {
      const parsed = parsePhotoUpload(fields);
      if (!parsed.ok) return parseFailure(parsed);
      const checked = checkUploadFile(file);
      if (!checked.ok) return checked.code === "too_large" ? mediaFail("too_large") : fieldFailure({ [UPLOAD_FIELD]: FILE_MESSAGE });
      const bytes = new Uint8Array(await checked.file.arrayBuffer());
      return answer(operation, await mediaService.uploadHaircutPhoto(session, { ...parsed.value, bytes }, now));
    }
    case "autorizar": {
      const parsed = parsePhotoConsent(fields);
      if (!parsed.ok) return parseFailure(parsed);
      const result = await mediaService.registerPhotoConsent(session, parsed.value, now);
      // The service refuses references that look like personal data (long digit runs, "@").
      return !result.ok && result.error.code === "invalid_input" ? fieldFailure({ referencia: REFERENCE_REFUSED }) : answer(operation, result);
    }
    case "revogar": {
      const parsed = parsePhotoRevoke(fields);
      return parsed.ok ? answer(operation, await mediaService.revokePhotoConsent(session, parsed.value, now)) : parseFailure(parsed);
    }
    default: {
      const parsed = parsePhotoTarget(fields);
      if (!parsed.ok) return parseFailure(parsed);
      const target = parsed.value;
      if (operation === "publicar") return answer(operation, await mediaService.publishPhoto(session, target, now));
      if (operation === "retirar") return answer(operation, await mediaService.unpublishPhoto(session, target, now));
      return answer(operation, await mediaService.deletePhoto(session, target, now));
    }
  }
}

function isOperation(value: unknown): value is Operation {
  return typeof value === "string" && (OPERATIONS as readonly string[]).includes(value);
}

/** Service messages are replaced by the fixed pt-BR texts: no internal detail reaches the page. */
function mediaFail(code: MediaErrorCode): Result {
  return { ok: false, error: { code, message: MEDIA_MESSAGES[code] ?? MEDIA_MESSAGES.storage_unavailable } };
}

function answer(operation: Operation, result: MediaResult<unknown>): Result {
  return result.ok ? { ok: true, data: { message: SUCCESS[operation] } } : mediaFail(result.error.code);
}
