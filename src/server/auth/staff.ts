import "server-only";

import { and, asc, count, eq, sql } from "drizzle-orm";
import { DatabaseError } from "pg";

import { getDb, type Executor } from "@/server/db/client";
import { users } from "@/server/db/schema";

import { appendAudit } from "./audit";
import { normalizeUsername } from "./credentials";
import { issuePasswordToken } from "./password-tokens";
import { can, type Capability, type Role } from "./permissions";
import { revokeUserSessions } from "./sessions";
import { fail, type AuthSession, type Result } from "./types";

export type StaffError = "forbidden" | "not_found" | "last_owner" | "invalid_input" | "username_taken";
export type StaffMember = { id: string; username: string; role: Role; active: boolean; hasPassword: boolean };

const FORBIDDEN = "Você não tem permissão para esta ação.";
const NOT_FOUND = "Usuário não encontrado.";
const LAST_OWNER = "A barbearia precisa de pelo menos um dono ativo.";

class StaffFailure extends Error {
  constructor(readonly result: { ok: false; error: { code: StaffError; message: string } }) {
    super(result.error.code);
  }
}

/**
 * Every staff mutation runs in a transaction that first locks the shop row,
 * serializing staff changes per shop, then re-reads the actor from the
 * database (role and active flag at this instant, not from the request).
 * With that lock, two owners deactivating each other concurrently can never
 * leave the shop without an active owner.
 */
async function withStaffLock<T>(
  actor: AuthSession,
  capability: Capability,
  work: (tx: Executor) => Promise<T>,
): Promise<Result<T, StaffError>> {
  try {
    const data = await getDb().transaction(async (tx) => {
      await tx.execute(sql`select id from shops where id = ${actor.shopId} for update`);
      const [current] = await tx
        .select({ role: users.role, active: users.active })
        .from(users)
        .where(and(eq(users.id, actor.userId), eq(users.shopId, actor.shopId)));
      if (!current?.active || !can(current.role, capability)) throw new StaffFailure(fail("forbidden", FORBIDDEN));
      return work(tx);
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof StaffFailure) return error.result;
    const cause = error instanceof Error && error.cause instanceof DatabaseError ? error.cause : error;
    if (cause instanceof DatabaseError && cause.code === "23505") return fail("username_taken", "Esse usuário já existe nesta barbearia.");
    throw error;
  }
}

/** Target user of the actor's shop; a user of another shop behaves as missing. */
async function findTarget(tx: Executor, actor: AuthSession, targetUserId: string) {
  const [target] = await tx
    .select({ id: users.id, username: users.username, role: users.role, active: users.active })
    .from(users)
    .where(and(eq(users.shopId, actor.shopId), sql`${users.id}::text = ${targetUserId}`));
  if (!target) throw new StaffFailure(fail("not_found", NOT_FOUND));
  return target;
}

async function assertNotLastOwner(tx: Executor, actor: AuthSession, target: { role: Role; active: boolean }) {
  if (target.role !== "owner" || !target.active) return;
  const [row] = await tx
    .select({ owners: count() })
    .from(users)
    .where(and(eq(users.shopId, actor.shopId), eq(users.role, "owner"), eq(users.active, true)));
  if ((row?.owners ?? 0) <= 1) throw new StaffFailure(fail("last_owner", LAST_OWNER));
}

export async function listStaff(actor: AuthSession): Promise<Result<StaffMember[], StaffError>> {
  if (!can(actor.role, "staff.manage")) return fail("forbidden", FORBIDDEN);
  const rows = await getDb()
    .select({ id: users.id, username: users.username, role: users.role, active: users.active, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.shopId, actor.shopId))
    .orderBy(asc(users.role), asc(users.username));
  return {
    ok: true,
    data: rows.map(({ passwordHash, ...row }) => ({ ...row, hasPassword: passwordHash !== null })),
  };
}

/** Owner creates a barber without a password; the barber sets it with the one-time code. */
export async function createBarber(actor: AuthSession, rawUsername: string, now: Date) {
  const username = normalizeUsername(rawUsername);
  if (!username) {
    return fail("invalid_input", "Use de 3 a 32 caracteres: letras sem acento, números, ponto, hífen ou sublinhado.");
  }
  return withStaffLock(actor, "staff.manage", async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ shopId: actor.shopId, username, role: "barber", createdAt: now, updatedAt: now })
      .returning({ id: users.id });
    if (!user) throw new Error("Insert returned no row");
    const code = await issuePasswordToken(tx, { shopId: actor.shopId, userId: user.id, purpose: "setup", now });
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "user.created", targetUserId: user.id, reason: "role=barber", at: now });
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "password_token.issued", targetUserId: user.id, reason: "setup", at: now });
    return { userId: user.id, username, ...code };
  });
}

/** Owner issues a new code for a barber who lost access. Owners recover through the platform team. */
export async function issueBarberReset(actor: AuthSession, targetUserId: string, now: Date) {
  return withStaffLock(actor, "staff.manage", async (tx) => {
    const target = await findTarget(tx, actor, targetUserId);
    if (target.role !== "barber" || !target.active) throw new StaffFailure(fail("forbidden", FORBIDDEN));
    const code = await issuePasswordToken(tx, { shopId: actor.shopId, userId: target.id, purpose: "recovery", now });
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "password_token.issued", targetUserId: target.id, reason: "recovery", at: now });
    return { username: target.username, ...code };
  });
}

export async function deactivateUser(actor: AuthSession, targetUserId: string, now: Date) {
  return withStaffLock(actor, "staff.manage", async (tx) => {
    const target = await findTarget(tx, actor, targetUserId);
    if (!target.active) return { revokedSessions: 0 };
    await assertNotLastOwner(tx, actor, target);
    await tx.update(users).set({ active: false, deactivatedAt: now, updatedAt: now }).where(eq(users.id, target.id));
    const revokedSessions = await revokeUserSessions(tx, { shopId: actor.shopId, userId: target.id, now, reason: "user_deactivated" });
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "user.deactivated", targetUserId: target.id, at: now });
    return { revokedSessions };
  });
}

/**
 * Role change applies on the next request (sessions re-read the role).
 * Not exposed in the UI: multiple owners / ownership transfer are pending a decision.
 */
export async function changeUserRole(actor: AuthSession, targetUserId: string, role: Role, now: Date) {
  return withStaffLock(actor, "staff.manage", async (tx) => {
    const target = await findTarget(tx, actor, targetUserId);
    if (target.role === role) return { role };
    if (role !== "owner") await assertNotLastOwner(tx, actor, target);
    await tx.update(users).set({ role, updatedAt: now }).where(eq(users.id, target.id));
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "user.role_changed", targetUserId: target.id, reason: `${target.role}->${role}`, at: now });
    return { role };
  });
}

export async function revokeStaffSessions(actor: AuthSession, targetUserId: string, now: Date) {
  return withStaffLock(actor, "staff.revoke_sessions", async (tx) => {
    const target = await findTarget(tx, actor, targetUserId);
    const revokedSessions = await revokeUserSessions(tx, { shopId: actor.shopId, userId: target.id, now, reason: "revoked_by_owner" });
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "sessions.revoked", targetUserId: target.id, at: now });
    return { revokedSessions };
  });
}
