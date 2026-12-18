import "server-only";

import { randomInt } from "node:crypto";

import { and, eq, gt, isNull, sql } from "drizzle-orm";

import { normalizeBrPhone } from "@/lib/br-phone";
import { hashPassword, isPasswordHashBusy, verifyPassword } from "@/server/auth/password-hash";
import { clearLoginAttempts, reserveLoginAttempt } from "@/server/auth/throttle";
import { getAuthConfig } from "@/server/auth/config";
import { generateToken, hashToken, isWellFormedToken } from "@/server/auth/tokens";
import { appendBookingAudit } from "@/server/booking/audit";
import { getDb, type Executor } from "@/server/db/client";
import { withShopRls } from "@/server/db/rls";
import { customers } from "@/server/db/schema-agenda";
import { customerAccounts, customerSessions } from "@/server/db/schema-customer-auth";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";

import { checkCustomerPassword, CUSTOMER_PASSWORD_MAX, CUSTOMER_PASSWORD_MESSAGES } from "./policy";

export const CUSTOMER_SESSION_DAYS = 30;
const RESET_MINUTES = 15;
const RESET_MAX_TRIES = 5;
export const ACCOUNT_CONSENT_VERSION = "conta-cliente-v1";

export type CustomerSession = { customerId: string; name: string; phone: string; accountCreatedAt: Date };
type Fail<C extends string> = { ok: false; error: { code: C; message: string } };
type Done<T, C extends string> = { ok: true; data: T } | Fail<C>;
const fail = <C extends string>(code: C, message: string): Fail<C> => ({ ok: false, error: { code, message } });

const INVALID = "Telefone ou senha incorretos.";
const LOCKED = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
const BUSY = "Muitos acessos ao mesmo tempo. Tente de novo em instantes.";
// Customers and staff share the attempts table; the prefix keeps them apart (usernames have no ':').
const sqlSetShop = (shopId: ShopId) => sql`select set_config('app.shop_id', ${shopId}, true)`;
const throttleKey = (phone: string) => `cliente:${phone}`;

async function busySafe<T, C extends string>(work: () => Promise<Done<T, C>>): Promise<Done<T, C | "busy">> {
  try {
    return await work();
  } catch (error) {
    if (isPasswordHashBusy(error)) return fail("busy", BUSY);
    throw error;
  }
}

async function newSession(tx: Executor, shopId: ShopId, customerId: string, now: Date): Promise<string> {
  const token = generateToken();
  await tx.insert(customerSessions).values({ shopId, customerId, tokenHash: hashToken(token), createdAt: now, expiresAt: new Date(now.getTime() + CUSTOMER_SESSION_DAYS * 86_400_000) });
  return token;
}

/** Creates the account (and the customer row, or reuses the one of earlier bookings of this phone) and signs in. */
export function registerCustomer(shopId: ShopId, input: { name: string; phone: string; password: string }, now: Date) {
  return busySafe<{ token: string }, "invalid_input" | "weak_password" | "phone_taken">(async () => {
    const name = input.name.trim().replace(/\s+/g, " ");
    const phone = normalizeBrPhone(input.phone);
    if (!phone || name.length < 2 || name.length > 80) return fail("invalid_input", "Confira o nome e o telefone com DDD.");
    const checked = checkCustomerPassword(input.password, phone);
    if (!checked.ok) return fail("weak_password", CUSTOMER_PASSWORD_MESSAGES[checked.reason]);
    const passwordHash = await hashPassword(checked.password);
    const store = tenantDb(shopId).booking;
    return store.transaction(async (tx) => {
      const customer = await store.ensureCustomerForAccount(tx, { name, phone, consentVersion: ACCOUNT_CONSENT_VERSION, at: now });
      const created = await tx.insert(customerAccounts).values({ customerId: customer.id, shopId, passwordHash, createdAt: now, passwordChangedAt: now }).onConflictDoNothing().returning({ id: customerAccounts.customerId });
      if (created.length === 0) return fail("phone_taken", "Este telefone já tem conta. Entre com a sua senha ou peça um código à barbearia.");
      await appendBookingAudit(tx, { shopId, actor: { type: "customer" }, action: "customer.account_created", targetRef: `cliente:${customer.id}`, at: now });
      return { ok: true as const, data: { token: await newSession(tx, shopId, customer.id, now) } };
    });
  });
}

export function loginCustomer(shopId: ShopId, input: { phone: string; password: string }, now: Date, previousToken?: string) {
  return busySafe<{ token: string }, "invalid_credentials" | "locked">(async () => {
    const phone = normalizeBrPhone(input.phone);
    const password = input.password.normalize("NFKC");
    if (!phone || password.length === 0 || [...password].length > CUSTOMER_PASSWORD_MAX) {
      await verifyPassword(null, password.slice(0, CUSTOMER_PASSWORD_MAX));
      return fail("invalid_credentials", INVALID);
    }
    if ((await reserveLoginAttempt(shopId, throttleKey(phone), now, getAuthConfig())) === "locked") return fail("locked", LOCKED);
    const account = await withShopRls(getDb(), shopId, async (tx) =>
      (await tx.select({ customerId: customerAccounts.customerId, passwordHash: customerAccounts.passwordHash }).from(customerAccounts).innerJoin(customers, and(eq(customers.id, customerAccounts.customerId), eq(customers.shopId, customerAccounts.shopId))).where(and(eq(customerAccounts.shopId, shopId), eq(customers.phone, phone))).limit(1))[0],
    );
    if (!(await verifyPassword(account?.passwordHash ?? null, password)) || !account) return fail("invalid_credentials", INVALID);
    await clearLoginAttempts(shopId, throttleKey(phone));
    const token = await withShopRls(getDb(), shopId, async (tx) => {
      await revoke(tx, shopId, previousToken, now);
      return newSession(tx, shopId, account.customerId, now);
    });
    return { ok: true as const, data: { token } };
  });
}

async function revoke(tx: Executor, shopId: ShopId, token: string | undefined, now: Date): Promise<void> {
  if (!token || !isWellFormedToken(token)) return;
  await tx.update(customerSessions).set({ revokedAt: now }).where(and(eq(customerSessions.shopId, shopId), eq(customerSessions.tokenHash, hashToken(token)), isNull(customerSessions.revokedAt)));
}

export function logoutCustomer(shopId: ShopId, token: string | undefined, now: Date): Promise<void> {
  return withShopRls(getDb(), shopId, (tx) => revoke(tx, shopId, token, now));
}

/** The signed-in customer of this shop, or null (unknown, expired, revoked or another shop's token). */
export async function findCustomerSession(shopId: ShopId, token: string | undefined, now: Date): Promise<CustomerSession | null> {
  if (!token || !isWellFormedToken(token)) return null;
  const [row] = await withShopRls(getDb(), shopId, (tx) =>
    tx
      .select({ customerId: customers.id, name: customers.name, phone: customers.phone, accountCreatedAt: customerAccounts.createdAt })
      .from(customerSessions)
      .innerJoin(customerAccounts, and(eq(customerAccounts.customerId, customerSessions.customerId), eq(customerAccounts.shopId, customerSessions.shopId)))
      .innerJoin(customers, and(eq(customers.id, customerSessions.customerId), eq(customers.shopId, customerSessions.shopId)))
      .where(and(eq(customerSessions.shopId, shopId), eq(customerSessions.tokenHash, hashToken(token)), isNull(customerSessions.revokedAt), gt(customerSessions.expiresAt, now)))
      .limit(1),
  );
  // An anonymized customer (retention) has no name or phone: the session no longer leads anywhere.
  return row?.name && row.phone ? { customerId: row.customerId, name: row.name, phone: row.phone, accountCreatedAt: row.accountCreatedAt } : null;
}

/** Owner side (the caller checks the permission inside the same transaction): a one-time code for the customer who forgot the password. */
export async function issueResetCode(tx: Executor, shopId: ShopId, rawPhone: string, now: Date, actorUserId: string): Promise<{ code: string } | null> {
  const phone = normalizeBrPhone(rawPhone);
  if (!phone) return null;
  await tx.execute(sqlSetShop(shopId));
  const [account] = await tx.select({ customerId: customerAccounts.customerId }).from(customerAccounts).innerJoin(customers, and(eq(customers.id, customerAccounts.customerId), eq(customers.shopId, customerAccounts.shopId))).where(and(eq(customerAccounts.shopId, shopId), eq(customers.phone, phone))).limit(1);
  if (!account) return null;
  const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
  await tx.update(customerAccounts).set({ resetCodeHash: hashToken(code), resetExpiresAt: new Date(now.getTime() + RESET_MINUTES * 60_000), resetAttempts: 0 }).where(and(eq(customerAccounts.shopId, shopId), eq(customerAccounts.customerId, account.customerId)));
  await appendBookingAudit(tx, { shopId, actor: { type: "user", userId: actorUserId }, action: "customer.password_reset_issued", targetRef: `cliente:${account.customerId}`, at: now });
  return { code };
}

/** The customer sets a new password with the owner's code; every other session of the account ends. */
export function resetCustomerPassword(shopId: ShopId, input: { phone: string; code: string; password: string }, now: Date) {
  return busySafe<{ token: string }, "invalid_code" | "weak_password">(async () => {
    const phone = normalizeBrPhone(input.phone);
    const code = input.code.replace(/\D/g, "");
    const INVALID_CODE = "Código inválido ou vencido. Peça um novo à barbearia.";
    if (!phone || code.length !== 8) return fail("invalid_code", INVALID_CODE);
    const checked = checkCustomerPassword(input.password, phone);
    if (!checked.ok) return fail("weak_password", CUSTOMER_PASSWORD_MESSAGES[checked.reason]);
    const passwordHash = await hashPassword(checked.password);
    return withShopRls(getDb(), shopId, async (tx) => {
      const [account] = await tx
        .select({ customerId: customerAccounts.customerId, resetCodeHash: customerAccounts.resetCodeHash, resetExpiresAt: customerAccounts.resetExpiresAt, resetAttempts: customerAccounts.resetAttempts })
        .from(customerAccounts)
        .innerJoin(customers, and(eq(customers.id, customerAccounts.customerId), eq(customers.shopId, customerAccounts.shopId)))
        .where(and(eq(customerAccounts.shopId, shopId), eq(customers.phone, phone)))
        .for("update")
        .limit(1);
      if (!account?.resetCodeHash || !account.resetExpiresAt || account.resetExpiresAt <= now || account.resetAttempts >= RESET_MAX_TRIES) return fail("invalid_code", INVALID_CODE);
      const where = and(eq(customerAccounts.shopId, shopId), eq(customerAccounts.customerId, account.customerId));
      if (account.resetCodeHash !== hashToken(code)) {
        await tx.update(customerAccounts).set({ resetAttempts: account.resetAttempts + 1 }).where(where);
        return fail("invalid_code", INVALID_CODE);
      }
      await tx.update(customerAccounts).set({ passwordHash, passwordChangedAt: now, resetCodeHash: null, resetExpiresAt: null, resetAttempts: 0 }).where(where);
      await tx.update(customerSessions).set({ revokedAt: now }).where(and(eq(customerSessions.shopId, shopId), eq(customerSessions.customerId, account.customerId), isNull(customerSessions.revokedAt)));
      await appendBookingAudit(tx, { shopId, actor: { type: "customer" }, action: "customer.password_reset", targetRef: `cliente:${account.customerId}`, at: now });
      await clearLoginAttempts(shopId, throttleKey(phone));
      return { ok: true as const, data: { token: await newSession(tx, shopId, account.customerId, now) } };
    });
  });
}
