import "server-only";

import { and, eq } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

import { getAuthConfig } from "./config";
import { normalizePassword, normalizeUsername, PASSWORD_MAX } from "./credentials";
import { hashPassword, isPasswordHashBusy, needsRehash, verifyPassword } from "./password-hash";
import { answerLoginChallenge, createLoginChallenge, requiresSecondFactor } from "./second-factor";
import { createSession, revokeSessionByToken } from "./sessions";
import { clearLoginAttempts, reserveLoginAttempt } from "./throttle";
import { fail, type Result } from "./types";

export type LoginInput = { shopId: ShopId; username: string; password: string; now: Date; previousToken?: string };
export type LoginError = "invalid_credentials" | "locked" | "busy";
/** A session, or (owner with two-step verification on) a challenge to answer with the code. */
export type LoginSuccess = { token: string } | { challenge: string };

// Same message for unknown user, wrong password, deactivated user and password not set yet.
const INVALID = "Usuário ou senha incorretos.";
const LOCKED = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
const BUSY = "Muitos acessos ao mesmo tempo. Tente de novo em instantes.";

export async function login(input: LoginInput): Promise<Result<LoginSuccess, LoginError>> {
  try {
    return await attemptLogin(input);
  } catch (error) {
    // Too many password checks at once (memory guard): nothing is decided, the person just retries.
    if (isPasswordHashBusy(error)) return fail("busy", BUSY);
    throw error;
  }
}

async function attemptLogin(input: LoginInput): Promise<Result<LoginSuccess, LoginError>> {
  const config = getAuthConfig();
  const username = normalizeUsername(input.username);
  const password = normalizePassword(input.password);

  if (!username || password.length === 0 || [...password].length > PASSWORD_MAX) {
    await verifyPassword(null, password.slice(0, PASSWORD_MAX));
    return fail("invalid_credentials", INVALID);
  }

  if ((await reserveLoginAttempt(input.shopId, username, input.now, config)) === "locked") {
    return fail("locked", LOCKED);
  }

  const [user] = await getDb()
    .select({ id: users.id, passwordHash: users.passwordHash, active: users.active })
    .from(users)
    .where(and(eq(users.shopId, input.shopId), eq(users.username, username)))
    .limit(1);
  const usableHash = user?.active ? user.passwordHash : null;
  const verified = await verifyPassword(usableHash, password);
  if (!user || !usableHash || !verified) return fail("invalid_credentials", INVALID);

  // Second step: no session yet, and the attempt stays counted in the lock until the code is right.
  if (await requiresSecondFactor(input.shopId, user.id)) {
    return { ok: true, data: { challenge: await createLoginChallenge(input.shopId, user.id, input.now) } };
  }

  await clearLoginAttempts(input.shopId, username);
  // Session fixation: any session the browser already carried is ended and a new token issued.
  await revokeSessionByToken(input.previousToken, input.shopId, input.now, "replaced_by_login");
  const token = await createSession(getDb(), { shopId: input.shopId, userId: user.id, now: input.now });

  if (needsRehash(usableHash)) {
    // Best effort: a busy moment only postpones the upgrade to the next login.
    const upgraded = await hashPassword(password).catch((error: unknown) => {
      if (isPasswordHashBusy(error)) return null;
      throw error;
    });
    if (upgraded) await getDb().update(users).set({ passwordHash: upgraded }).where(eq(users.id, user.id));
  }
  return { ok: true, data: { token } };
}

export type CodeLoginError = "invalid_code" | "expired";
const INVALID_CODE = "Código incorreto. Confira o código no aplicativo e tente de novo.";
const EXPIRED = "O tempo para digitar o código terminou. Entre de novo com usuário e senha.";

/** Second step of the login: the code of the app (or a recovery code) turns the challenge into a session. */
export async function loginWithCode(input: { shopId: ShopId; challenge: string; code: string; now: Date; previousToken?: string }): Promise<Result<{ token: string }, CodeLoginError>> {
  const outcome = await answerLoginChallenge(input.shopId, input.challenge, input.code, input.now);
  if (!outcome.ok) return outcome.reason === "expired" ? fail("expired", EXPIRED) : fail("invalid_code", INVALID_CODE);
  await clearLoginAttempts(input.shopId, outcome.username);
  await revokeSessionByToken(input.previousToken, input.shopId, input.now, "replaced_by_login");
  return { ok: true, data: { token: await createSession(getDb(), { shopId: input.shopId, userId: outcome.userId, now: input.now }) } };
}
