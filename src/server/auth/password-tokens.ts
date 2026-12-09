import "server-only";

import { and, eq, gt, isNull } from "drizzle-orm";

import { getDb, type Executor } from "@/server/db/client";
import { loginThrottles, passwordTokens, users } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

import { appendAudit } from "./audit";
import { getAuthConfig } from "./config";
import { checkPasswordPolicy, type PasswordPolicyResult } from "./credentials";
import { hashPassword, PasswordHashBusyError } from "./password-hash";
import { revokeUserSessions } from "./sessions";
import { generateToken, hashToken, isWellFormedToken } from "./tokens";
import { fail, type Result } from "./types";

const MINUTE = 60_000;
export type PasswordTokenPurpose = "setup" | "recovery";

/**
 * Issues a one-time code (random, 256 bits) bound to the user and the shop.
 * Only its SHA-256 is stored; earlier unused codes of the same user are revoked.
 * The caller shows the code once and must never log it.
 */
export async function issuePasswordToken(
  db: Executor,
  input: { shopId: ShopId; userId: string; purpose: PasswordTokenPurpose; now: Date },
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(input.now.getTime() + getAuthConfig().passwordTokenMinutes * MINUTE);
  await db
    .update(passwordTokens)
    .set({ revokedAt: input.now })
    .where(
      and(
        eq(passwordTokens.shopId, input.shopId),
        eq(passwordTokens.userId, input.userId),
        isNull(passwordTokens.consumedAt),
        isNull(passwordTokens.revokedAt),
      ),
    );
  await db.insert(passwordTokens).values({
    shopId: input.shopId,
    userId: input.userId,
    tokenHash: hashToken(token),
    purpose: input.purpose,
    expiresAt,
    createdAt: input.now,
  });
  return { token, expiresAt };
}

export type SetPasswordError = "invalid_token" | "busy" | Exclude<PasswordPolicyResult, { ok: true }>["reason"];

const INVALID_TOKEN = "Código inválido ou expirado. Peça um novo código.";
const POLICY_MESSAGES: Record<Exclude<SetPasswordError, "invalid_token" | "busy">, string> = {
  too_short: "A senha precisa ter pelo menos 15 caracteres. Uma frase com espaços funciona bem.",
  too_long: "A senha pode ter no máximo 128 caracteres.",
  too_common: "Essa senha é muito comum ou previsível. Escolha outra.",
  contains_context: "A senha não pode conter seu usuário nem o endereço da barbearia.",
};

class TokenRaceLost extends Error {}

/**
 * Consumes the code and sets the new password atomically: the code is marked
 * used, the hash replaced, every previous session revoked, the login counter
 * cleared and the audit written in one transaction. A code that is expired,
 * already used, revoked or from another shop gives the same generic error.
 */
export async function setPasswordWithToken(input: {
  shopId: ShopId;
  shopSlug: string;
  token: string;
  newPassword: string;
  now: Date;
}): Promise<Result<{ username: string }, SetPasswordError>> {
  if (!isWellFormedToken(input.token)) return fail("invalid_token", INVALID_TOKEN);
  const tokenHash = hashToken(input.token);
  const usable = and(
    eq(passwordTokens.tokenHash, tokenHash),
    eq(passwordTokens.shopId, input.shopId),
    isNull(passwordTokens.consumedAt),
    isNull(passwordTokens.revokedAt),
    gt(passwordTokens.expiresAt, input.now),
  );

  // Peek (no write) to check the policy against the username before spending the code.
  const [target] = await getDb()
    .select({ username: users.username })
    .from(passwordTokens)
    .innerJoin(users, and(eq(users.id, passwordTokens.userId), eq(users.shopId, passwordTokens.shopId)))
    .where(and(usable, eq(users.active, true)))
    .limit(1);
  if (!target) return fail("invalid_token", INVALID_TOKEN);

  const policy = checkPasswordPolicy(input.newPassword, { username: target.username, shopSlug: input.shopSlug });
  if (!policy.ok) return fail(policy.reason, POLICY_MESSAGES[policy.reason]);
  let passwordHash: string;
  try {
    passwordHash = await hashPassword(policy.password);
  } catch (error) {
    // Too many password computations at once (memory guard): the code is not consumed, the person retries.
    if (error instanceof PasswordHashBusyError) return fail("busy", "Muitos acessos ao mesmo tempo. Tente de novo em instantes.");
    throw error;
  }

  try {
    const username = await getDb().transaction(async (tx) => {
      const [token] = await tx
        .update(passwordTokens)
        .set({ consumedAt: input.now })
        .where(usable)
        .returning({ userId: passwordTokens.userId, purpose: passwordTokens.purpose });
      if (!token) throw new TokenRaceLost();

      const [user] = await tx
        .update(users)
        .set({ passwordHash, passwordChangedAt: input.now, updatedAt: input.now })
        .where(and(eq(users.id, token.userId), eq(users.shopId, input.shopId), eq(users.active, true)))
        .returning({ id: users.id, username: users.username });
      if (!user) throw new TokenRaceLost();

      await revokeUserSessions(tx, { shopId: input.shopId, userId: user.id, now: input.now, reason: "password_changed" });
      await tx
        .delete(loginThrottles)
        .where(and(eq(loginThrottles.shopId, input.shopId), eq(loginThrottles.username, user.username)));
      await appendAudit(tx, {
        shopId: input.shopId,
        actor: { type: "user", userId: user.id },
        action: token.purpose === "setup" ? "password.set" : "password.recovered",
        targetUserId: user.id,
        at: input.now,
      });
      return user.username;
    });
    return { ok: true, data: { username } };
  } catch (error) {
    if (error instanceof TokenRaceLost) return fail("invalid_token", INVALID_TOKEN);
    throw error;
  }
}
