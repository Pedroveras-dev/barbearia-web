import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { loginThrottles } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

import type { AuthConfig } from "./config";

const MINUTE = 60_000;

/**
 * Reserves one login attempt for (shop, identifier) BEFORE the password is
 * checked, in a single atomic upsert (PostgreSQL row lock), so concurrent
 * attempts cannot exceed the limit and counters are shared by all processes
 * and survive restarts.
 *
 * - The attempt counts as a failure up front; a successful login clears it.
 * - The attempt that reaches `loginMaxFailures` within the window starts the
 *   lock (`loginLockMinutes`). While locked nothing is written, so attempts
 *   during the lock never extend it.
 * - Unknown identifiers go through the same path (no enumeration).
 */
export async function reserveLoginAttempt(
  shopId: ShopId,
  username: string,
  now: Date,
  config: Pick<AuthConfig, "loginMaxFailures" | "loginWindowMinutes" | "loginLockMinutes">,
): Promise<"allowed" | "locked"> {
  const windowCutoff = new Date(now.getTime() - config.loginWindowMinutes * MINUTE).toISOString();
  const lockUntil = new Date(now.getTime() + config.loginLockMinutes * MINUTE).toISOString();
  const nowIso = now.toISOString();
  const max = config.loginMaxFailures;
  const expired = sql`t.window_started_at <= ${windowCutoff}::timestamptz`;
  const nextFailures = sql`case when ${expired} then 1 else t.failures + 1 end`;

  const result = await getDb().execute(sql`
    insert into login_throttles as t (shop_id, username, failures, window_started_at, locked_until)
    values (${shopId}, ${username}, 1, ${nowIso}::timestamptz,
            case when 1 >= ${max}::int then ${lockUntil}::timestamptz else null end)
    on conflict (shop_id, username) do update set
      failures = ${nextFailures},
      window_started_at = case when ${expired} then ${nowIso}::timestamptz else t.window_started_at end,
      locked_until = case when ${nextFailures} >= ${max}::int then ${lockUntil}::timestamptz else null end
    where t.locked_until is null or t.locked_until <= ${nowIso}::timestamptz
    returning t.failures`);
  return result.rows.length > 0 ? "allowed" : "locked";
}

/** After a successful login or a password reset. Existing sessions are never touched here. */
export async function clearLoginAttempts(shopId: ShopId, username: string): Promise<void> {
  await getDb()
    .delete(loginThrottles)
    .where(and(eq(loginThrottles.shopId, shopId), eq(loginThrottles.username, username)));
}
