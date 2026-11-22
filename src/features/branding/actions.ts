"use server";

import { refresh } from "next/cache";

import { requireActionSession } from "@/features/auth";
import { checkUploadFile, formFields, parseLogoUpload, UPLOAD_FIELD, type PanelActionResult } from "@/features/haircuts";
import { logger } from "@/lib/logger";
import { MEDIA_MESSAGES, mediaService, type MediaErrorCode } from "@/server/media";

type Result = PanelActionResult;
const BAD_REQUEST = { ok: false as const, error: { code: "bad_request", message: "Não foi possível concluir. Recarregue a página e tente de novo." } };
const mediaFail = (code: MediaErrorCode) => ({ ok: false as const, error: { code, message: MEDIA_MESSAGES[code] ?? MEDIA_MESSAGES.storage_unavailable } });

function failed(action: string, error: unknown) {
  logger.error({ area: "logo", acao: action, erro: error instanceof Error ? error.name : "desconhecido" }, "falha numa ação da logo");
  return mediaFail("storage_unavailable");
}

/** Owner only (re-checked by the media service inside its transaction). The logo is public by nature. */
export async function uploadLogoAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData, UPLOAD_FIELD);
  if (!raw || !parseLogoUpload(raw).ok) return BAD_REQUEST;
  const checked = checkUploadFile(formData.get(UPLOAD_FIELD));
  if (!checked.ok) {
    return checked.code === "too_large"
      ? mediaFail("too_large")
      : { ok: false, error: { code: "invalid_input", message: "Escolha uma imagem JPEG, PNG ou WebP de até 8 MB.", fields: { [UPLOAD_FIELD]: "Escolha uma imagem JPEG, PNG ou WebP de até 8 MB." } } };
  }
  try {
    const result = await mediaService.uploadLogo(session, { bytes: new Uint8Array(await checked.file.arrayBuffer()) }, new Date());
    if (!result.ok) return mediaFail(result.error.code);
  } catch (error) {
    return failed("enviar", error);
  }
  refresh();
  return { ok: true, data: { message: "Logo atualizada. Ela já aparece no cabeçalho do site." } };
}

export async function removeLogoAction(_prev: Result, formData: FormData): Promise<Result> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const raw = formFields(formData);
  if (!raw || !parseLogoUpload(raw).ok) return BAD_REQUEST;
  try {
    const result = await mediaService.removeLogo(session, new Date());
    if (!result.ok) return mediaFail(result.error.code);
  } catch (error) {
    return failed("remover", error);
  }
  refresh();
  return { ok: true, data: { message: "Logo removida. O site volta a mostrar as iniciais da barbearia." } };
}
