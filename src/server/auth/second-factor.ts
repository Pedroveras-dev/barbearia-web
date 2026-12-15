import "server-only";

import { and, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { getDb, type Executor } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { loginChallenges, secondFactorRecoveryCodes, userSecondFactors } from "@/server/db/schema-second-factor";
import type { ShopId } from "@/server/db/shop-id";
import { decryptSecret, encryptSecret } from "@/server/payments/crypto";

import { appendAudit } from "./audit";
import { getAuthConfig } from "./config";
import { withStaffLock } from "./staff";
import { generateToken, hashToken, isWellFormedToken } from "./tokens";
import { matchTotp, newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUri } from "./totp";
import { fail, type Result } from "./types";
import type { AuthSession } from "./types";

/**
 * Owner two-step verification (guide Fase 3, item 22): an authenticator app
 * (TOTP) plus 10 single-use recovery codes. Only owners turn it on (the
 * "staff.manage" capability, re-read in the transaction). The secret is
 * encrypted with AUTH_SECOND_FACTOR_KEY bound to shop and user; without the
 * key the feature is unavailable, never silently weaker.
 */
export const CHALLENGE_MINUTES = 5;
export const MAX_CODE_ATTEMPTS = 3;

export type SecondFactorState = "unavailable" | "off" | "pending" | "on";
type Error2fa = "unavailable" | "forbidden" | "invalid_code" | "not_pending" | "not_enabled";

const MESSAGES: Record<Error2fa, string> = {
  unavailable: "A verificação em duas etapas ainda não foi configurada no servidor. Fale com a equipe.",
  forbidden: "Só o dono pode mudar a verificação em duas etapas da própria conta.",
  invalid_code: "Código incorreto ou vencido. Confira o relógio do celular e tente o código novo.",
  not_pending: "Comece de novo: gere uma nova chave.",
  not_enabled: "A verificação em duas etapas não está ligada.",
};
const failure = <T>(code: Error2fa): Result<T, Error2fa> => fail(code, MESSAGES[code]);

const aad = (shopId: string, userId: string) => `2fa:${shopId}:${userId}`;
const own = (shopId: string, userId: string) => and(eq(userSecondFactors.shopId, shopId), eq(userSecondFactors.userId, userId));

async function factorRow(db: Executor, shopId: string, userId: string) {
  const [row] = await db.select().from(userSecondFactors).where(own(shopId, userId)).limit(1);
  return row ?? null;
}

export async function secondFactorState(session: Pick<AuthSession, "shopId" | "userId">): Promise<SecondFactorState> {
  if (!getAuthConfig().secondFactorKey) return "unavailable";
  const row = await factorRow(getDb(), session.shopId, session.userId);
  return !row ? "off" : row.enabledAt ? "on" : "pending";
}

/** Whether the login of this user needs the second step (enabled factor). */
export async function requiresSecondFactor(shopId: ShopId, userId: string): Promise<boolean> {
  const row = await factorRow(getDb(), shopId, userId);
  return row?.enabledAt != null;
}

/** Step 1: a new secret, pending until a code from the app confirms it. Replaces an unconfirmed one. */
export async function startEnrollment(session: AuthSession, now: Date): Promise<Result<{ secret: string; uri: string }, Error2fa>> {
  const key = getAuthConfig().secondFactorKey;
  if (!key) return failure("unavailable");
  const secret = newTotpSecret();
  const result = await withStaffLock(session, "staff.manage", async (tx) => {
    const current = await factorRow(tx, session.shopId, session.userId);
    if (current?.enabledAt) return false;
    const secretEnc = encryptSecret(secret, key, aad(session.shopId, session.userId));
    await tx
      .insert(userSecondFactors)
      .values({
        userId: session.userId,
        shopId: session.shopId,
        secretEnc,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: userSecondFactors.userId,
        set: { secretEnc, createdAt: now, lastStep: null },
        where: isNull(userSecondFactors.enabledAt),
      });
    return true;
  });
  if (!result.ok) return failure("forbidden");
  if (!result.data) return failure("not_pending");
  return {
    ok: true,
    data: {
      secret,
      uri: otpauthUri({
        secret,
        issuer: "Barbearia Web",
        account: session.username,
      }),
    },
  };
}

/** Step 2: a valid code turns it on; the recovery codes are returned once and only their hashes kept. */
export async function confirmEnrollment(session: AuthSession, code: string, now: Date): Promise<Result<{ recoveryCodes: string[] }, Error2fa>> {
  const key = getAuthConfig().secondFactorKey;
  if (!key) return failure("unavailable");
  const codes = newRecoveryCodes();
  const result = await withStaffLock(session, "staff.manage", async (tx): Promise<Error2fa | null> => {
    const row = await factorRow(tx, session.shopId, session.userId);
    if (!row || row.enabledAt) return "not_pending";
    const step = matchTotp(decryptSecret(row.secretEnc, key, aad(session.shopId, session.userId)), code, now);
    if (step === null) return "invalid_code";
    await tx
      .update(userSecondFactors)
      .set({ enabledAt: now, lastStep: step })
      .where(and(own(session.shopId, session.userId), isNull(userSecondFactors.enabledAt)));
    await tx.delete(secondFactorRecoveryCodes).where(and(eq(secondFactorRecoveryCodes.shopId, session.shopId), eq(secondFactorRecoveryCodes.userId, session.userId)));
    await tx.insert(secondFactorRecoveryCodes).values(
      codes.map((c) => ({
        shopId: session.shopId,
        userId: session.userId,
        codeHash: hashToken(c),
      })),
    );
    await appendAudit(tx, {
      shopId: session.shopId,
      actor: { type: "user", userId: session.userId },
      action: "second_factor.enabled",
      targetUserId: session.userId,
      at: now,
    });
    return null;
  });
  if (!result.ok) return failure("forbidden");
  return result.data ? failure(result.data) : { ok: true, data: { recoveryCodes: codes } };
}

/**
 * Checks a code of an enabled factor inside `tx`: an app code newer than the
 * last one used, or an unused recovery code. Each succeeds once, also under
 * concurrency (conditional updates).
 */
async function useCode(tx: Executor, key: string, shopId: string, userId: string, code: string, now: Date): Promise<"app" | "recovery" | null> {
  const row = await factorRow(tx, shopId, userId);
  if (!row?.enabledAt) return null;
  const step = matchTotp(decryptSecret(row.secretEnc, key, aad(shopId, userId)), code, now);
  if (step !== null) {
    const updated = await tx
      .update(userSecondFactors)
      .set({ lastStep: step })
      .where(and(own(shopId, userId), isNotNull(userSecondFactors.enabledAt), or(isNull(userSecondFactors.lastStep), lt(userSecondFactors.lastStep, step))))
      .returning({ userId: userSecondFactors.userId });
    return updated.length > 0 ? "app" : null;
  }
  const recovery = normalizeRecoveryCode(code);
  if (!recovery) return null;
  const used = await tx
    .update(secondFactorRecoveryCodes)
    .set({ usedAt: now })
    .where(
      and(
        eq(secondFactorRecoveryCodes.shopId, shopId),
        eq(secondFactorRecoveryCodes.userId, userId),
        eq(secondFactorRecoveryCodes.codeHash, hashToken(recovery)),
        isNull(secondFactorRecoveryCodes.usedAt),
      ),
    )
    .returning({ id: secondFactorRecoveryCodes.id });
  if (used.length === 0) return null;
  await appendAudit(tx, {
    shopId: shopId as ShopId,
    actor: { type: "user", userId },
    action: "second_factor.recovery_used",
    targetUserId: userId,
    at: now,
  });
  return "recovery";
}

/** Turning it off needs a current code (app or recovery): a stolen session alone cannot do it. */
export async function disableSecondFactor(session: AuthSession, code: string, now: Date): Promise<Result<undefined, Error2fa>> {
  const key = getAuthConfig().secondFactorKey;
  if (!key) return failure("unavailable");
  const result = await withStaffLock(session, "staff.manage", async (tx): Promise<Error2fa | null> => {
    if (!(await factorRow(tx, session.shopId, session.userId))?.enabledAt) return "not_enabled";
    if (!(await useCode(tx, key, session.shopId, session.userId, code, now))) return "invalid_code";
    await tx.delete(userSecondFactors).where(own(session.shopId, session.userId));
    await tx.delete(secondFactorRecoveryCodes).where(and(eq(secondFactorRecoveryCodes.shopId, session.shopId), eq(secondFactorRecoveryCodes.userId, session.userId)));
    await appendAudit(tx, {
      shopId: session.shopId,
      actor: { type: "user", userId: session.userId },
      action: "second_factor.disabled",
      targetUserId: session.userId,
      at: now,
    });
    return null;
  });
  if (!result.ok) return failure("forbidden");
  return result.data ? failure(result.data) : { ok: true, data: undefined };
}

/** Password accepted for a user with the factor on: a short-lived challenge instead of a session. */
export async function createLoginChallenge(shopId: ShopId, userId: string, now: Date): Promise<string> {
  const token = generateToken();
  await getDb()
    .insert(loginChallenges)
    .values({
      shopId,
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + CHALLENGE_MINUTES * 60_000),
      createdAt: now,
    });
  return token;
}

export type ChallengeOutcome = { ok: true; userId: string; username: string } | { ok: false; reason: "expired" | "invalid_code" };

/**
 * The code of a login challenge. Every try is counted first (at most 3 per
 * challenge, each password success also counts in the login lock), then the
 * code is checked; success consumes the challenge once. A deactivated user
 * or a challenge of another shop behaves as expired.
 */
export async function answerLoginChallenge(shopId: ShopId, token: string, code: string, now: Date): Promise<ChallengeOutcome> {
  const key = getAuthConfig().secondFactorKey;
  if (!key || !isWellFormedToken(token)) return { ok: false, reason: "expired" };
  const live = and(eq(loginChallenges.shopId, shopId), eq(loginChallenges.tokenHash, hashToken(token)), isNull(loginChallenges.consumedAt), gt(loginChallenges.expiresAt, now));
  const [counted] = await getDb()
    .update(loginChallenges)
    .set({ attempts: sql`${loginChallenges.attempts} + 1` })
    .where(and(live, lt(loginChallenges.attempts, MAX_CODE_ATTEMPTS)))
    .returning({
      id: loginChallenges.id,
      userId: loginChallenges.userId,
      attempts: loginChallenges.attempts,
    });
  if (!counted) return { ok: false, reason: "expired" };

  return getDb()
    .transaction(async (tx): Promise<ChallengeOutcome> => {
      const [user] = await tx
        .select({ username: users.username, active: users.active })
        .from(users)
        .where(and(eq(users.shopId, shopId), eq(users.id, counted.userId)));
      if (!user?.active) return { ok: false, reason: "expired" };
      if (!(await useCode(tx, key, shopId, counted.userId, code, now))) {
        return {
          ok: false,
          reason: counted.attempts >= MAX_CODE_ATTEMPTS ? "expired" : "invalid_code",
        };
      }
      const consumed = await tx
        .update(loginChallenges)
        .set({ consumedAt: now })
        .where(and(eq(loginChallenges.id, counted.id), isNull(loginChallenges.consumedAt)))
        .returning({ id: loginChallenges.id });
      // Answered at the same time with another valid code: roll this one back (its code stays unused).
      if (consumed.length === 0) throw new ChallengeTaken();
      return { ok: true, userId: counted.userId, username: user.username };
    })
    .catch((error: unknown) => {
      if (error instanceof ChallengeTaken) return { ok: false, reason: "expired" } as const;
      throw error;
    });
}

class ChallengeTaken extends Error {}
