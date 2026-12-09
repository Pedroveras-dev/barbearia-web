import "server-only";

import { and, eq } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

import { getAuthConfig } from "./config";
import { normalizePassword, normalizeUsername, PASSWORD_MAX } from "./credentials";
import { hashPassword, needsRehash, PasswordHashBusyError, verifyPassword } from "./password-hash";
import { createSession, revokeSessionByToken } from "./sessions";
import { clearLoginAttempts, reserveLoginAttempt } from "./throttle";
import { fail, type Result } from "./types";

export type LoginInput = { shopId: ShopId; username: string; password: string; now: Date; previousToken?: string };
export type LoginError = "invalid_credentials" | "locked" | "busy";

// Same message for unknown user, wrong password, deactivated user and password not set yet.
const INVALID = "Usuário ou senha incorretos.";
const LOCKED = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
const BUSY = "Muitos acessos ao mesmo tempo. Tente de novo em instantes.";

export async function login(input: LoginInput): Promise<Result<{ token: string }, LoginError>> {
  try {
    return await attemptLogin(input);
  } catch (error) {
    // Too many password checks at once (memory guard): nothing is decided, the person just retries.
    if (error instanceof PasswordHashBusyError) return fail("busy", BUSY);
    throw error;
  }
}

async function attemptLogin(input: LoginInput): Promise<Result<{ token: string }, LoginError>> {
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

  await clearLoginAttempts(input.shopId, username);
  // Session fixation: any session the browser already carried is ended and a new token issued.
  await revokeSessionByToken(input.previousToken, input.shopId, input.now, "replaced_by_login");
  const token = await createSession(getDb(), { shopId: input.shopId, userId: user.id, now: input.now });

  if (needsRehash(usableHash)) {
    // Best effort: a busy moment only postpones the upgrade to the next login.
    const upgraded = await hashPassword(password).catch((error: unknown) => {
      if (error instanceof PasswordHashBusyError) return null;
      throw error;
    });
    if (upgraded) await getDb().update(users).set({ passwordHash: upgraded }).where(eq(users.id, user.id));
  }
  return { ok: true, data: { token } };
}
