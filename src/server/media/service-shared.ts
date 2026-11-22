import "server-only";

import { DatabaseError } from "pg";

import { logger } from "@/lib/logger";
import { appendAudit, type AuditAction } from "@/server/auth/audit";
import { can } from "@/server/auth/permissions";
import { withStaffLock } from "@/server/auth/staff";
import { fail, type AuthSession } from "@/server/auth/types";
import type { Executor } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import type { CleanupRef, MediaStore } from "@/server/db/tenant-media";

import { looksPersonal } from "@/lib/personal-text";

import { MEDIA_LIMITS, MEDIA_MESSAGES, type MediaErrorCode, type MediaResult, type PhotoKind } from "./contract";
import type { ObjectStorage } from "./storage";

/** Injected so tests can use a temporary local store or a failing fake. */
export type MediaDeps = { storage: () => ObjectStorage | null };

/** Thrown inside a locked transaction to roll it back with a contract error. */
export class MediaFailure extends Error {
  constructor(readonly code: MediaErrorCode) {
    super(code);
  }
}

export const failure = (code: MediaErrorCode) => fail(code, MEDIA_MESSAGES[code]);

/** Early, cheap refusal (the session role); the transaction re-reads role and active flag. */
export const mayManage = (actor: AuthSession) => can(actor.role, "catalog.manage");

function databaseMessage(error: unknown): string | null {
  const cause = error instanceof Error && error.cause instanceof DatabaseError ? error.cause : error;
  return cause instanceof DatabaseError ? cause.message : null;
}

/**
 * One transaction with the shop row locked and the actor re-read as an active
 * owner (withStaffLock, "catalog.manage"); the store is bound to the actor's shop.
 */
export async function locked<T>(actor: AuthSession, work: (media: MediaStore, tx: Executor) => Promise<T>): Promise<MediaResult<T>> {
  try {
    const result = await withStaffLock(actor, "catalog.manage", (tx) => work(tenantDb(actor.shopId, tx).media, tx));
    if (result.ok) return { ok: true, data: result.data };
    if (result.error.code === "forbidden") return failure("forbidden");
    throw new Error(`Unexpected staff error in a media operation: ${result.error.code}`);
  } catch (error) {
    if (error instanceof MediaFailure) return failure(error.code);
    // Database guard (trigger media_assets_require_consent), should the service check ever miss.
    if (databaseMessage(error) === "consent_required") return failure("consent_required");
    throw error;
  }
}

export function audit(tx: Executor, actor: AuthSession, action: AuditAction, targetRef: string, now: Date, reason?: string): Promise<void> {
  return appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action, targetRef, reason, at: now });
}

/** Error name only: never keys, secrets, URLs or file content. */
export function logStorageError(operation: string, error: unknown): void {
  logger.error({ area: "midia", erro: error instanceof Error ? error.name : "desconhecido" }, `armazenamento indisponível: ${operation}`);
}

/**
 * After a commit that stopped referencing objects: delete them now and drop
 * their rows. A failure never fails the user action: the row stays (attempts
 * counted) for `npm run media:cleanup`.
 */
export async function settleRemovals(storage: ObjectStorage | null, actor: AuthSession, refs: readonly CleanupRef[]): Promise<void> {
  if (!storage || refs.length === 0) return;
  const media = tenantDb(actor.shopId).media;
  for (const ref of refs) {
    try {
      await storage.delete(ref.bucket, ref.key);
      await media.removeCleanup(ref.id);
    } catch (error) {
      logStorageError("remoção imediata", error);
      await media.bumpCleanupAttempts(ref.id).catch((bumpError: unknown) => logStorageError("contagem de tentativas", bumpError));
    }
  }
}

const CONTROL = /[\u0000-\u001f\u007f]/;

/** Trimmed single-line text of 1..max characters, or null. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= max && !CONTROL.test(text) ? text : null;
}

/**
 * Free text that is kept (consent reference, revocation reason) or published
 * (alt text). Mitigation against personal data (A06): no e-mail sign and no
 * run of 8+ digits (phone, CPF). Not a guarantee: the forms also ask for it.
 */
export function cleanNonPersonalText(value: unknown, max: number): string | null {
  const text = cleanText(value, max);
  return text !== null && !looksPersonal(text) ? text : null;
}

/** Short reference to the signed term (e.g. "termo em papel nº 12"). */
export function cleanReference(value: unknown): string | null {
  return cleanNonPersonalText(value, MEDIA_LIMITS.referenceMax);
}

export const isPhotoKind = (value: unknown): value is PhotoKind => value === "cover" || value === "before" || value === "after";
