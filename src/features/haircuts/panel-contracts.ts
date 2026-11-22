import { z } from "zod";

import { looksPersonal, PERSONAL_TEXT_MESSAGE } from "@/lib/personal-text";
import { slugify } from "@/lib/slug";
import { MEDIA_LIMITS, type PhotoKind } from "@/server/media/contract";

/**
 * Panel forms of the showcase (T10): haircut text, publication and photos.
 * Field names are the pt-BR names of the HTML forms. Shop, role, actor, slug
 * and time never come from a form: any unknown key makes the whole request a
 * bad request (strict), instead of being silently dropped. A known field with
 * an invalid value is reported per field, so the form can point at it.
 */

export type FieldErrors = Record<string, string>;
export type Parsed<T> = { ok: true; value: T } | { ok: false; kind: "bad_request" } | { ok: false; kind: "invalid"; fields: FieldErrors };

export type HaircutFields = { name: string; description: string | null; categoryLabel: string | null; position: number };
export type HaircutStatus = "draft" | "published";

/** Name of the file input of the photo and logo upload forms. */
export const UPLOAD_FIELD = "arquivo";

export const HAIRCUT_LIMITS = { nameMax: 80, descriptionMax: 500, categoryMax: 40, positionMax: 9999 } as const;

/** pt-BR form value ↔ stored photo kind. */
export const KIND_FROM_FORM = { capa: "cover", antes: "before", depois: "after" } as const satisfies Record<string, PhotoKind>;
export const KIND_TO_FORM: Record<PhotoKind, keyof typeof KIND_FROM_FORM> = { cover: "capa", before: "antes", after: "depois" };

export const FIELD_MESSAGES = {
  nome: `Informe o nome do corte, com até ${HAIRCUT_LIMITS.nameMax} caracteres.`,
  descricao: `A descrição pode ter até ${HAIRCUT_LIMITS.descriptionMax} caracteres.`,
  categoria: `A categoria pode ter até ${HAIRCUT_LIMITS.categoryMax} caracteres e precisa ter letras ou números.`,
  posicao: `Informe a posição com um número inteiro de 0 a ${HAIRCUT_LIMITS.positionMax}.`,
  alt: `Descreva a foto para quem não pode vê-la, com até ${MEDIA_LIMITS.altMax} caracteres.`,
  referencia: `Informe a referência do termo, com até ${MEDIA_LIMITS.referenceMax} caracteres.`,
  confirmacao: "Marque a confirmação de que o cliente autorizou o uso desta foto.",
  motivo: `Informe o motivo, com até ${MEDIA_LIMITS.revokeReasonMax} caracteres.`,
} as const;

const BAD: Parsed<never> = { ok: false, kind: "bad_request" };
// Generous bound on every raw text field: validation happens below, this only caps work.
const text = z.string().max(4000);
const uuid = z.uuid();
const revision = (value: string) => (/^\d{1,9}$/.test(value) ? Number(value) : null);

/**
 * Text fields of a submitted form. React's own `$ACTION_*` fields (progressive
 * enhancement) are dropped; a repeated field or a file where text is expected
 * makes it unusable (null). `fileField` is left out (read separately).
 */
export function formFields(data: FormData, fileField?: string): Record<string, string> | null {
  const fields: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (key.startsWith("$ACTION_") || key === fileField) continue;
    if (typeof value !== "string" || Object.hasOwn(fields, key)) return null;
    fields[key] = value;
  }
  return fields;
}

function shape<K extends string>(raw: unknown, required: readonly K[], optional: readonly K[] = []): Partial<Record<K, string>> | null {
  const entries = [...required.map((key) => [key, text] as const), ...optional.map((key) => [key, text.optional()] as const)];
  const parsed = z.strictObject(Object.fromEntries(entries)).safeParse(raw);
  return parsed.success ? (parsed.data as Partial<Record<K, string>>) : null;
}

function haircutValues(raw: Partial<Record<"nome" | "descricao" | "categoria" | "posicao", string>>): Parsed<HaircutFields> {
  const fields: FieldErrors = {};
  const name = (raw.nome ?? "").trim();
  const description = (raw.descricao ?? "").trim();
  const category = (raw.categoria ?? "").trim();
  const position = (raw.posicao ?? "").trim();
  if (name.length < 1 || name.length > HAIRCUT_LIMITS.nameMax) fields.nome = FIELD_MESSAGES.nome;
  if (description.length > HAIRCUT_LIMITS.descriptionMax) fields.descricao = FIELD_MESSAGES.descricao;
  if (category.length > HAIRCUT_LIMITS.categoryMax || (category !== "" && slugify(category) === "")) fields.categoria = FIELD_MESSAGES.categoria;
  if (position !== "" && !/^\d{1,4}$/.test(position)) fields.posicao = FIELD_MESSAGES.posicao;
  if (Object.keys(fields).length > 0) return { ok: false, kind: "invalid", fields };
  return {
    ok: true,
    value: { name, description: description || null, categoryLabel: category || null, position: position === "" ? 0 : Number(position) },
  };
}

const HAIRCUT_TEXT = ["nome", "descricao", "categoria", "posicao"] as const;

/** New haircut: always created as a draft (publishing is a separate, explicit step). */
export function parseHaircutCreate(raw: unknown): Parsed<HaircutFields> {
  const fields = shape(raw, ["nome"], ["descricao", "categoria", "posicao"]);
  return fields ? haircutValues(fields) : BAD;
}

export function parseHaircutUpdate(raw: unknown): Parsed<HaircutFields & { id: string; revision: number }> {
  const fields = shape(raw, ["corte", "revisao", "nome"], HAIRCUT_TEXT.filter((key) => key !== "nome"));
  const expected = fields?.revisao !== undefined ? revision(fields.revisao) : null;
  if (!fields || !uuid.safeParse(fields.corte).success || expected === null) return BAD;
  const values = haircutValues(fields);
  return values.ok ? { ok: true, value: { id: fields.corte as string, revision: expected, ...values.value } } : values;
}

/** "Publicar" / "Retirar da publicação" (= back to draft). */
export function parseHaircutStatus(raw: unknown): Parsed<{ id: string; revision: number; status: HaircutStatus }> {
  const fields = shape(raw, ["corte", "revisao", "situacao"]);
  const expected = fields?.revisao !== undefined ? revision(fields.revisao) : null;
  if (!fields || !uuid.safeParse(fields.corte).success || expected === null) return BAD;
  const status = fields.situacao === "publicado" ? "published" : fields.situacao === "rascunho" ? "draft" : null;
  return status ? { ok: true, value: { id: fields.corte as string, revision: expected, status } } : BAD;
}

export function parseHaircutDelete(raw: unknown): Parsed<{ id: string; revision: number }> {
  const fields = shape(raw, ["corte", "revisao"]);
  const expected = fields?.revisao !== undefined ? revision(fields.revisao) : null;
  if (!fields || !uuid.safeParse(fields.corte).success || expected === null) return BAD;
  return { ok: true, value: { id: fields.corte as string, revision: expected } };
}

/** Text fields of the upload form (the file is read with checkUploadFile). */
export function parsePhotoUpload(raw: unknown): Parsed<{ haircutId: string; kind: PhotoKind; alt: string }> {
  const fields = shape(raw, ["corte", "tipo", "alt"]);
  if (!fields || !uuid.safeParse(fields.corte).success || !Object.hasOwn(KIND_FROM_FORM, fields.tipo ?? "")) return BAD;
  const alt = (fields.alt ?? "").trim();
  if (alt.length < 1 || alt.length > MEDIA_LIMITS.altMax) return { ok: false, kind: "invalid", fields: { alt: FIELD_MESSAGES.alt } };
  if (looksPersonal(alt)) return { ok: false, kind: "invalid", fields: { alt: PERSONAL_TEXT_MESSAGE } };
  return { ok: true, value: { haircutId: fields.corte as string, kind: KIND_FROM_FORM[fields.tipo as keyof typeof KIND_FROM_FORM], alt } };
}

/** The owner's declaration: a short reference to the signed term plus the explicit confirmation (A06). */
export function parsePhotoConsent(raw: unknown): Parsed<{ mediaId: string; reference: string; confirmed: true }> {
  const fields = shape(raw, ["foto", "referencia"], ["confirmacao"]);
  if (!fields || !uuid.safeParse(fields.foto).success) return BAD;
  if (fields.confirmacao !== undefined && fields.confirmacao !== "sim") return BAD;
  const reference = (fields.referencia ?? "").trim();
  const errors: FieldErrors = {};
  if (reference.length < 1 || reference.length > MEDIA_LIMITS.referenceMax) errors.referencia = FIELD_MESSAGES.referencia;
  else if (looksPersonal(reference)) errors.referencia = PERSONAL_TEXT_MESSAGE;
  if (fields.confirmacao !== "sim") errors.confirmacao = FIELD_MESSAGES.confirmacao;
  if (Object.keys(errors).length > 0) return { ok: false, kind: "invalid", fields: errors };
  return { ok: true, value: { mediaId: fields.foto as string, reference, confirmed: true } };
}

export function parsePhotoRevoke(raw: unknown): Parsed<{ mediaId: string; reason: string }> {
  const fields = shape(raw, ["foto", "motivo"]);
  if (!fields || !uuid.safeParse(fields.foto).success) return BAD;
  const reason = (fields.motivo ?? "").trim();
  if (reason.length < 1 || reason.length > MEDIA_LIMITS.revokeReasonMax) return { ok: false, kind: "invalid", fields: { motivo: FIELD_MESSAGES.motivo } };
  if (looksPersonal(reason)) return { ok: false, kind: "invalid", fields: { motivo: PERSONAL_TEXT_MESSAGE } };
  return { ok: true, value: { mediaId: fields.foto as string, reason } };
}

/** Publish, unpublish and delete name only the photo. */
export function parsePhotoTarget(raw: unknown): Parsed<{ mediaId: string }> {
  const fields = shape(raw, ["foto"]);
  if (!fields || !uuid.safeParse(fields.foto).success) return BAD;
  return { ok: true, value: { mediaId: fields.foto as string } };
}

export function parseLogoUpload(raw: unknown): Parsed<Record<string, never>> {
  return shape(raw, []) ? { ok: true, value: {} } : BAD;
}

/**
 * Convenience check before reading the bytes. The real limits (decoded
 * format, pixels, animation) are enforced by the media service on the content.
 */
export function checkUploadFile(value: unknown): { ok: true; file: File } | { ok: false; code: "invalid_input" | "too_large" } {
  if (!(value instanceof File) || value.size === 0) return { ok: false, code: "invalid_input" };
  if (value.size > MEDIA_LIMITS.maxUploadBytes) return { ok: false, code: "too_large" };
  return { ok: true, file: value };
}
