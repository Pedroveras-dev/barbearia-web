import "server-only";

import { slugify } from "@/lib/slug";
import { appendAudit } from "@/server/auth/audit";
import { can } from "@/server/auth/permissions";
import { withStaffLock } from "@/server/auth/staff";
import { fail, type AuthSession, type Result } from "@/server/auth/types";
import { tenantDb } from "@/server/db/tenant";
import type { PanelHaircutRow, PanelHaircutValues } from "@/server/db/tenant-haircut-admin";

import { CATEGORY_SLUG_MAX } from "../contracts";
import type { HaircutFields, HaircutStatus } from "../panel-contracts";

export type HaircutAdminError = "forbidden" | "not_found" | "conflict" | "has_uploads";
export type { PanelHaircutRow };

export const ADMIN_MESSAGES: Record<HaircutAdminError, string> = {
  forbidden: "Somente o dono da barbearia pode gerenciar a vitrine.",
  not_found: "Corte não encontrado. Ele pode ter sido excluído; volte para a lista de cortes.",
  conflict: "O corte foi alterado em outra tela. Nada foi salvo.",
  has_uploads: "Este corte tem fotos enviadas. Exclua as fotos primeiro; depois exclua o corte.",
};

type AdminResult<T> = Result<T, HaircutAdminError>;
/** The open transaction withStaffLock hands to its work (raw db access stays in src/server). */
type Executor = Parameters<Parameters<typeof withStaffLock>[2]>[0];
type Outcome<T> = { ok: true; data: T } | { ok: false; code: Exclude<HaircutAdminError, "forbidden"> };

/** Panel reads are owner-only, like the writes (the page shows a notice to barbers). */
export async function loadPanelCatalog(actor: AuthSession): Promise<PanelHaircutRow[] | null> {
  if (!can(actor.role, "catalog.manage")) return null;
  return tenantDb(actor.shopId).haircutAdmin.listForPanel();
}

export async function loadPanelHaircut(actor: AuthSession, id: string): Promise<PanelHaircutRow | null> {
  if (!can(actor.role, "catalog.manage")) return null;
  return tenantDb(actor.shopId).haircutAdmin.findForPanel(id);
}

/**
 * Every write: the shop row is locked and the actor re-read (active owner)
 * inside one transaction, the statement is bound to the session's shop, and
 * the audit entry is appended in the same transaction. Shop and actor come
 * only from the validated session; the instant is the server clock (`now`).
 */
async function write<T>(actor: AuthSession, work: (tx: Executor) => Promise<Outcome<T>>): Promise<AdminResult<T>> {
  const result = await withStaffLock(actor, "catalog.manage", work);
  if (!result.ok) return fail("forbidden", ADMIN_MESSAGES.forbidden);
  const outcome = result.data;
  return outcome.ok ? { ok: true, data: outcome.data } : fail(outcome.code, ADMIN_MESSAGES[outcome.code]);
}

/** Reuses the label another haircut of the shop already shows for the same category (P-T06). */
async function resolveValues(tx: Executor, actor: AuthSession, fields: HaircutFields, exceptId?: string): Promise<PanelHaircutValues> {
  const { categoryLabel, ...rest } = fields;
  if (!categoryLabel) return { ...rest, category: null };
  const slug = slugify(categoryLabel).slice(0, CATEGORY_SLUG_MAX).replace(/-+$/, "");
  const existing = await tenantDb(actor.shopId, tx).haircutAdmin.categoryLabelFor(slug, exceptId);
  return { ...rest, category: { label: existing ?? categoryLabel, slug } };
}

const audit = (tx: Executor, actor: AuthSession, action: "haircut.created" | "haircut.updated" | "haircut.deleted", id: string, reason: string, now: Date) =>
  appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action, targetRef: `corte:${id}`, reason, at: now });

export function createHaircut(actor: AuthSession, fields: HaircutFields, now: Date): Promise<AdminResult<{ id: string; slug: string }>> {
  return write(actor, async (tx) => {
    const values = await resolveValues(tx, actor, fields);
    const created = await tenantDb(actor.shopId, tx).haircutAdmin.create(values, now);
    await audit(tx, actor, "haircut.created", created.id, "criado como rascunho", now);
    return { ok: true, data: { id: created.id, slug: created.slug } };
  });
}

export function updateHaircut(
  actor: AuthSession,
  input: HaircutFields & { id: string; revision: number },
  now: Date,
): Promise<AdminResult<{ revision: number }>> {
  return write(actor, async (tx) => {
    const store = tenantDb(actor.shopId, tx).haircutAdmin;
    const { id, revision, ...fields } = input;
    const saved = await store.update(id, revision, await resolveValues(tx, actor, fields, id), now);
    if (!saved) return { ok: false, code: (await store.findForPanel(id)) ? "conflict" : "not_found" };
    await audit(tx, actor, "haircut.updated", id, "texto alterado", now);
    return { ok: true, data: saved };
  });
}

/** "Publicar" / "Retirar da publicação" (back to draft). Photos keep their own state. */
export function setHaircutStatus(
  actor: AuthSession,
  input: { id: string; revision: number; status: HaircutStatus },
  now: Date,
): Promise<AdminResult<{ revision: number }>> {
  return write(actor, async (tx) => {
    const store = tenantDb(actor.shopId, tx).haircutAdmin;
    const saved = await store.setStatus(input.id, input.revision, input.status, now);
    if (!saved) return { ok: false, code: (await store.findForPanel(input.id)) ? "conflict" : "not_found" };
    await audit(tx, actor, "haircut.updated", input.id, input.status === "published" ? "publicado" : "retirado da publicação", now);
    return { ok: true, data: saved };
  });
}

/** Refused while an uploaded photo occupies a slot (it must be deleted through the media service first). */
export function deleteHaircut(actor: AuthSession, input: { id: string; revision: number }, now: Date): Promise<AdminResult<void>> {
  return write(actor, async (tx) => {
    const outcome = await tenantDb(actor.shopId, tx).haircutAdmin.remove(input.id, input.revision);
    if (outcome !== "deleted") return { ok: false, code: outcome };
    await audit(tx, actor, "haircut.deleted", input.id, "excluído", now);
    return { ok: true, data: undefined };
  });
}
