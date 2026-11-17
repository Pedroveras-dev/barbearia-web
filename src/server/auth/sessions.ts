import "server-only";

import { and, eq, gt, isNull, lt } from "drizzle-orm";

import { getDb, type Executor } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

import { getAuthConfig } from "./config";
import { isRole } from "./permissions";
import { evaluateSession, type SessionState } from "./session-rules";
import { generateToken, hashToken, isWellFormedToken } from "./tokens";
import type { AuthSession } from "./types";

const MINUTE = 60_000;
/** Activity is written at most once a minute; idle expiry is therefore at most 1 min early. */
const TOUCH_GRANULARITY_MS = MINUTE;

export type SessionCheck =
  | { status: "valid"; session: AuthSession }
  | { status: "none" }
  | { status: "ended"; reason: Exclude<SessionState, "valid"> }
  | { status: "foreign" };

export async function createSession(db: Executor, input: { shopId: ShopId; userId: string; now: Date }): Promise<string> {
  const token = generateToken();
  await db.insert(sessions).values({
    id: hashToken(token),
    shopId: input.shopId,
    userId: input.userId,
    createdAt: input.now,
    lastSeenAt: input.now,
  });
  return token;
}

/**
 * Validates the cookie token for the shop selected by the host. Role and
 * active flag come from `users` on every call, so role changes and
 * deactivation apply immediately. `touch` records user activity; automatic
 * polling must call it with `touch: false` so it never keeps a session alive.
 *
 * Centralized exception: the token lookup is not filtered by shop, only so a
 * session of another shop can be answered with 403 ("foreign") instead of data.
 */
export async function checkSession(
  token: string | undefined,
  shopId: ShopId,
  now: Date,
  options: { touch: boolean },
): Promise<SessionCheck> {
  if (!token || !isWellFormedToken(token)) return { status: "none" };
  const id = hashToken(token);
  const [row] = await getDb()
    .select({
      shopId: sessions.shopId,
      userId: sessions.userId,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      revokedAt: sessions.revokedAt,
      username: users.username,
      role: users.role,
      active: users.active,
    })
    .from(sessions)
    .innerJoin(users, and(eq(users.id, sessions.userId), eq(users.shopId, sessions.shopId)))
    .where(eq(sessions.id, id))
    .limit(1);

  if (!row) return { status: "none" };
  if (row.shopId !== shopId) return { status: "foreign" };

  const config = getAuthConfig();
  const limits = { absoluteMinutes: config.sessionAbsoluteMinutes, idleMinutes: config.sessionIdleMinutes };
  const state = evaluateSession({ ...row, userActive: row.active }, now, limits);
  if (state !== "valid") return { status: "ended", reason: state };
  if (!isRole(row.role)) return { status: "ended", reason: "revoked" };

  if (options.touch && now.getTime() - row.lastSeenAt.getTime() >= TOUCH_GRANULARITY_MS) {
    const idleCutoff = new Date(now.getTime() - limits.idleMinutes * MINUTE);
    await getDb()
      .update(sessions)
      .set({ lastSeenAt: now })
      .where(
        and(eq(sessions.id, id), isNull(sessions.revokedAt), lt(sessions.lastSeenAt, now), gt(sessions.lastSeenAt, idleCutoff)),
      );
  }

  return {
    status: "valid",
    session: { sessionId: id, userId: row.userId, shopId, username: row.username, role: row.role },
  };
}

/** Logout: the row is revoked, so a copied cookie stops working immediately. */
export async function revokeSessionByToken(token: string | undefined, shopId: ShopId, now: Date, reason: string): Promise<void> {
  if (!token || !isWellFormedToken(token)) return;
  await getDb()
    .update(sessions)
    .set({ revokedAt: now, revokedReason: reason })
    .where(and(eq(sessions.id, hashToken(token)), eq(sessions.shopId, shopId), isNull(sessions.revokedAt)));
}

export async function revokeUserSessions(
  db: Executor,
  input: { shopId: ShopId; userId: string; now: Date; reason: string },
): Promise<number> {
  const revoked = await db
    .update(sessions)
    .set({ revokedAt: input.now, revokedReason: input.reason })
    .where(and(eq(sessions.shopId, input.shopId), eq(sessions.userId, input.userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return revoked.length;
}
