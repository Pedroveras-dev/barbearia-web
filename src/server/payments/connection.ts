import "server-only";

import { eq } from "drizzle-orm";

import { getPlatformEnv } from "@/lib/env";
import { withStaffLock } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import { appendBookingAudit } from "@/server/booking/audit";
import { findBookingByToken } from "@/server/booking/customer";
import { getDb } from "@/server/db/client";
import { shops } from "@/server/db/schema";
import type { Booking } from "@/server/db/schema-agenda";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import type { PaymentAccount } from "@/server/db/schema-payments";

import { getPaymentsConfig, type PaymentsConfig } from "./config";
import { depositHeld } from "./deposit";
import { decryptSecret, encryptSecret, signState, verifyState } from "./crypto";
import { authorizationUrl, exchangeCode, refreshTokens, type Fetch } from "./mercado-pago";

const STATE_MINUTES = 10;
/** Renew the access token when less than this is left (it lasts 180 days). */
const REFRESH_BEFORE_MS = 7 * 24 * 3600_000;

/**
 * Pix is offered only with the platform's Mercado Pago application
 * configured AND an active connection of the shop's own account whose mode
 * matches PAYMENTS_MODE (a sandbox account never charges in live mode).
 */
export async function isPixReady(shopId: ShopId): Promise<boolean> {
  const config = getPaymentsConfig();
  if (!config) return false;
  const account = await tenantDb(shopId).payments.activeAccount();
  return account !== null && account.liveMode === config.PAYMENTS_MODE;
}

/** Deposit actually paid for the booking of this private link (null when none). */
export async function paidDepositCents(shopId: ShopId, token: string): Promise<number | null> {
  const booking = await findBookingByToken(shopId, token);
  if (!booking) return null;
  return (await depositHeld(shopId, booking))?.netCents ?? null;
}

/** Same, for a booking already loaded (customer account). */
export async function paidDepositForBooking(shopId: ShopId, booking: Booking): Promise<number | null> {
  return (await depositHeld(shopId, booking))?.netCents ?? null;
}

/** Step 1 (owner only): URL of Mercado Pago's consent screen, with a signed, short-lived state. */
export async function startConnection(actor: AuthSession, now: Date): Promise<{ ok: true; url: string } | { ok: false; error: "not_configured" | "forbidden" }> {
  const config = getPaymentsConfig();
  if (!config) return { ok: false, error: "not_configured" };
  const allowed = await withStaffLock(actor, "shop.manage_public", async () => true);
  if (!allowed.ok) return { ok: false, error: "forbidden" };
  const state = signState({ shopId: actor.shopId, userId: actor.userId, expiresAt: now.getTime() + STATE_MINUTES * 60_000 }, config.PAYMENTS_ENCRYPTION_KEY);
  return { ok: true, url: authorizationUrl({ clientId: config.MP_CLIENT_ID, redirectUri: config.MP_REDIRECT_URI, state }) };
}

/**
 * Step 2a (callback on the platform host, where there is no owner session):
 * only checks the signed state and forwards code and state to the panel of
 * the shop that started it. Nothing is exchanged nor stored here.
 */
export async function forwardCallback(input: { state: string; code: string; now: Date }): Promise<{ ok: true; url: string } | { ok: false }> {
  const config = getPaymentsConfig();
  const verified = config ? verifyState(input.state, config.PAYMENTS_ENCRYPTION_KEY, input.now) : null;
  if (!config || !verified || !/^[\w-]{1,200}$/.test(input.code)) return { ok: false };
  const query = new URLSearchParams({ code: input.code, state: input.state });
  return { ok: true, url: await shopUrl(verified.shopId as ShopId, config.MP_REDIRECT_URI, `/painel/agenda/pix?${query}`) };
}

/**
 * Step 2b (on the shop's own host, behind its owner session): the state must
 * name THIS session's shop and user, so a code swapped by someone else, or a
 * state of another shop, is refused (OAuth CSRF). Then the owner is re-checked
 * in the transaction, the code exchanged and the tokens stored encrypted.
 */
export async function finishConnection(
  session: AuthSession,
  input: { state: string; code: string; now: Date },
  fetchImpl: Fetch = fetch,
): Promise<{ ok: true } | { ok: false; error: "invalid_state" | "forbidden" | "provider" | "wrong_mode" }> {
  const config = getPaymentsConfig();
  const verified = config ? verifyState(input.state, config.PAYMENTS_ENCRYPTION_KEY, input.now) : null;
  if (!config || !verified || !/^[\w-]{1,200}$/.test(input.code)) return { ok: false, error: "invalid_state" };
  if (verified.shopId !== session.shopId || verified.userId !== session.userId) return { ok: false, error: "invalid_state" };
  const allowed = await withStaffLock(session, "shop.manage_public", async () => true);
  if (!allowed.ok) return { ok: false, error: "forbidden" };

  let tokens;
  try {
    tokens = await exchangeCode(fetchImpl, { clientId: config.MP_CLIENT_ID, clientSecret: config.MP_CLIENT_SECRET, code: input.code, redirectUri: config.MP_REDIRECT_URI });
  } catch {
    return { ok: false, error: "provider" };
  }
  const mode = tokens.liveMode ? "live" : "sandbox";
  if (mode !== config.PAYMENTS_MODE) return { ok: false, error: "wrong_mode" };
  const key = config.PAYMENTS_ENCRYPTION_KEY;
  const saved = await withStaffLock(session, "shop.manage_public", async (tx) => {
    await tenantDb(session.shopId, tx).payments.connect({
      provider: "mercado_pago",
      providerUserId: tokens.userId,
      liveMode: mode,
      accessTokenEnc: encryptSecret(tokens.accessToken, key, session.shopId),
      refreshTokenEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken, key, session.shopId) : null,
      expiresAt: new Date(input.now.getTime() + tokens.expiresInSeconds * 1000),
      connectedBy: session.userId,
      connectedAt: input.now,
    });
    await appendBookingAudit(tx, { shopId: session.shopId, actor: { type: "user", userId: session.userId }, action: "payment.connected", reason: `mercado_pago ${mode}`, at: input.now });
  });
  return saved.ok ? { ok: true } : { ok: false, error: "forbidden" };
}

/** URL on the shop's own host, with the scheme and port of the registered callback. */
async function shopUrl(shopId: ShopId, callback: string, path: string): Promise<string> {
  const [shop] = await getDb().select({ slug: shops.slug }).from(shops).where(eq(shops.id, shopId));
  const callbackUrl = new URL(callback);
  const root = getPlatformEnv().PLATFORM_ROOT_DOMAIN;
  const port = callbackUrl.port ? `:${callbackUrl.port}` : "";
  return `${callbackUrl.protocol}//${shop?.slug ?? ""}.${root}${port}${path}`;
}

export async function disconnect(actor: AuthSession, now: Date): Promise<boolean> {
  const result = await withStaffLock(actor, "shop.manage_public", async (tx) => {
    const done = await tenantDb(actor.shopId, tx).payments.disconnect(now);
    if (done) await appendBookingAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "payment.disconnected", at: now });
    return done;
  });
  return result.ok && result.data;
}

/**
 * Decrypted access token of the shop's active account, refreshed first when
 * close to expiry. Never returned to a client nor logged.
 */
export async function accessTokenFor(shopId: ShopId, now: Date, fetchImpl: Fetch = fetch): Promise<{ token: string; account: PaymentAccount; config: PaymentsConfig } | null> {
  const config = getPaymentsConfig();
  if (!config) return null;
  const store = tenantDb(shopId).payments;
  const account = await store.activeAccount();
  if (!account || account.liveMode !== config.PAYMENTS_MODE) return null;
  const key = config.PAYMENTS_ENCRYPTION_KEY;
  if (account.expiresAt.getTime() - now.getTime() > REFRESH_BEFORE_MS || !account.refreshTokenEnc) {
    return account.expiresAt > now ? { token: decryptSecret(account.accessTokenEnc, key, shopId), account, config } : null;
  }
  const fresh = await refreshTokens(fetchImpl, { clientId: config.MP_CLIENT_ID, clientSecret: config.MP_CLIENT_SECRET, refreshToken: decryptSecret(account.refreshTokenEnc, key, shopId) });
  await store.updateTokens(account.id, {
    accessTokenEnc: encryptSecret(fresh.accessToken, key, shopId),
    refreshTokenEnc: fresh.refreshToken ? encryptSecret(fresh.refreshToken, key, shopId) : account.refreshTokenEnc,
    expiresAt: new Date(now.getTime() + fresh.expiresInSeconds * 1000),
  });
  return { token: fresh.accessToken, account, config };
}
