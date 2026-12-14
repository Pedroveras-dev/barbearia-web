import { createHmac } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBooking } from "@/server/booking/create";
import { getDb } from "@/server/db/client";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { ensurePixCharge } from "@/server/payments/checkout";
import { finishConnection } from "@/server/payments/connection";
import { encryptSecret, signState } from "@/server/payments/crypto";
import type { Fetch } from "@/server/payments/mercado-pago";
import { MAX_REFUND_ATTEMPTS, processRefunds } from "@/server/payments/refunds";
import { expireHolds } from "@/server/payments/tasks";
import { handleMercadoPagoWebhook } from "@/server/payments/webhook";

import { agendaShop, bookingInput, later, NOW, type AgendaShop } from "./booking-fixtures";

// Fictitious configuration, for tests only (sandbox).
const KEY = "a".repeat(64);
const SECRET = "segredo-webhook-de-teste";
const ENV = { MP_CLIENT_ID: "123", MP_CLIENT_SECRET: "segredo-app", MP_REDIRECT_URI: "https://barbearia.test/api/pagamentos/retorno", MP_WEBHOOK_SECRET: SECRET, PAYMENTS_ENCRYPTION_KEY: KEY, PAYMENTS_MODE: "sandbox" };
const URL_A = "https://a.barbearia.test/api/webhooks/pix";

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
});
afterEach(() => vi.unstubAllEnvs());

async function connect(shop: AgendaShop, token: string) {
  const shopId = shop.id;
  await tenantDb(shopId).payments.connect({
    provider: "mercado_pago",
    providerUserId: `mp-${token}`,
    liveMode: "sandbox",
    accessTokenEnc: encryptSecret(token, KEY, shopId),
    refreshTokenEnc: null,
    expiresAt: later(180 * 24 * 60),
    connectedBy: shop.owner.userId,
    connectedAt: NOW,
  });
}

/** Fake Mercado Pago: charges by id; answers for the shop's token only. */
function fakeProvider(token: string) {
  const charges = new Map<string, { id: number; status: string; transaction_amount: number; external_reference: string; date_approved: string | null }>();
  let next = 1000;
  const calls: { path: string; method: string }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push({ path: url.pathname, method });
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
    if (auth !== `Bearer ${token}`) return Response.json({ error: "unauthorized" }, { status: 401 });
    if (method === "POST" && url.pathname === "/v1/payments") {
      const body = JSON.parse(String(init?.body)) as { transaction_amount: number; external_reference: string };
      const charge = { id: next++, status: "pending", transaction_amount: body.transaction_amount, external_reference: body.external_reference, date_approved: null };
      charges.set(String(charge.id), charge);
      return Response.json({ ...charge, point_of_interaction: { transaction_data: { qr_code: `pix-${charge.id}` } } }, { status: 201 });
    }
    const refund = /^\/v1\/payments\/(\d+)\/refunds$/.exec(url.pathname);
    if (method === "POST" && refund) return Response.json({ id: 1 }, { status: 201 });
    const get = /^\/v1\/payments\/(\d+)$/.exec(url.pathname);
    if (get && charges.has(get[1]!)) return Response.json(charges.get(get[1]!));
    return Response.json({ error: "not_found" }, { status: 404 });
  }) as Fetch;
  const approve = (id: string) => {
    const c = charges.get(id)!;
    c.status = "approved";
    c.date_approved = NOW.toISOString();
  };
  return { fetchImpl, calls, charges, approve };
}

function notification(shopId: ShopId, dataId: string, now: Date, requestId = `req-${dataId}-${now.getTime()}`) {
  const ts = String(Math.floor(now.getTime() / 1000));
  const v1 = createHmac("sha256", SECRET).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest("hex");
  return { shopId, signature: `ts=${ts},v1=${v1}`, requestId, queryDataId: dataId, body: { type: "payment", action: "payment.updated", id: requestId, data: { id: dataId } }, now };
}

async function pendingBooking(shop: AgendaShop, hhmm: string, phone = "85988887777") {
  const created = await createBooking(shop.id, bookingInput(shop, hhmm, phone), NOW, true);
  if (!created.ok) throw new Error(`booking: ${created.error}`);
  return created.data.booking;
}

async function charge(shop: AgendaShop, provider: ReturnType<typeof fakeProvider>, hhmm: string) {
  const booking = await pendingBooking(shop, hhmm);
  const checkout = await ensurePixCharge(shop.id, booking, URL_A, NOW, provider.fetchImpl);
  if (checkout.kind !== "pix") throw new Error(`checkout: ${checkout.kind}`);
  const payment = await tenantDb(shop.id).payments.latestForBooking(booking.id);
  return { booking, checkout, providerId: payment!.providerPaymentId! };
}

describe("Pix deposit (guide 3.2–3.4)", () => {
  it("creates one charge per booking, for the snapshot deposit, expiring with the hold", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const { booking, checkout } = await charge(a, mp, "10:00");
    expect(booking.state).toBe("pending_payment");
    expect(checkout).toMatchObject({ kind: "pix", amountCents: 700, expiresAt: later(30) });
    // Reloading the page reuses the same charge.
    expect(await ensurePixCharge(a.id, booking, URL_A, later(1), mp.fetchImpl)).toMatchObject({ kind: "pix", qrCode: checkout.qrCode });
    expect(mp.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("confirms on a signed notification re-read from the provider, once", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const { booking, providerId } = await charge(a, mp, "10:00");
    mp.approve(providerId);
    const note = notification(a.id, providerId, later(5));
    expect(await handleMercadoPagoWebhook(note, mp.fetchImpl)).toEqual({ status: 200, code: "confirmed" });
    expect(await handleMercadoPagoWebhook(note, mp.fetchImpl)).toEqual({ status: 200, code: "duplicate" });
    // A new notification about the same payment does nothing more.
    expect((await handleMercadoPagoWebhook(notification(a.id, providerId, later(6)), mp.fetchImpl)).code).toBe("already_approved");
    expect((await tenantDb(a.id).booking.findById(booking.id))?.state).toBe("booked");
    const audits = await getDb().execute<{ n: number }>(sql`select count(*)::int as n from audit_events where shop_id = ${a.id} and action = 'payment.confirmed'`);
    expect(audits.rows[0]?.n).toBe(1);
  });

  it("ignores the body: a pending payment at the provider confirms nothing", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const { booking, providerId } = await charge(a, mp, "10:00");
    const note = { ...notification(a.id, providerId, later(5)), body: { type: "payment", action: "payment.updated", status: "approved", data: { id: providerId } } };
    expect((await handleMercadoPagoWebhook(note, mp.fetchImpl)).code).toBe("status_pending");
    expect((await tenantDb(a.id).booking.findById(booking.id))?.state).toBe("pending_payment");
  });

  it("refuses an invalid signature without storing the event", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const { providerId } = await charge(a, mp, "10:00");
    const note = { ...notification(a.id, providerId, later(5)), signature: "ts=1,v1=" + "0".repeat(64) };
    expect((await handleMercadoPagoWebhook(note, mp.fetchImpl)).status).toBe(401);
    const events = await getDb().execute<{ n: number }>(sql`select count(*)::int as n from payment_events`);
    expect(events.rows[0]?.n).toBe(0);
  });

  it("isolates shops: A's payment notified on B is unknown, and B's token cannot read it", async () => {
    const a = await agendaShop("a", { deposit: true });
    const b = await agendaShop("b", { deposit: true });
    await connect(a, "tok-a");
    await connect(b, "tok-b");
    const mpA = fakeProvider("tok-a");
    const { booking, providerId } = await charge(a, mpA, "10:00");
    mpA.approve(providerId);
    const onB = await handleMercadoPagoWebhook(notification(b.id, providerId, later(5)), mpA.fetchImpl);
    expect(onB.code).not.toBe("confirmed");
    expect((await tenantDb(a.id).booking.findById(booking.id))?.state).toBe("pending_payment");
    expect(await tenantDb(b.id).payments.latestForBooking(booking.id)).toBeNull();
  });

  it("late payment: confirmed while the slot is free, refunded in full when it was taken", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const free = await charge(a, mp, "10:00");
    const taken = await charge(a, mp, "14:00");
    expect(await expireHolds(a.id, later(31))).toBe(2);
    // Someone else books 14:00 after it was released.
    expect((await createBooking(a.id, bookingInput(a, "14:00", "85911112222"), later(32), false)).ok).toBe(true);

    mp.approve(free.providerId);
    mp.approve(taken.providerId);
    expect((await handleMercadoPagoWebhook(notification(a.id, free.providerId, later(40)), mp.fetchImpl)).code).toBe("late_confirmed");
    expect((await handleMercadoPagoWebhook(notification(a.id, taken.providerId, later(40)), mp.fetchImpl)).code).toBe("refund_full");
    expect((await tenantDb(a.id).booking.findById(free.booking.id))?.state).toBe("booked");
    expect((await tenantDb(a.id).booking.findById(taken.booking.id))?.state).toBe("expired");
    const refund = await tenantDb(a.id).payments.latestForBooking(taken.booking.id);
    expect(refund).toMatchObject({ refundStatus: "pending", refundCents: 700 });

    expect(await processRefunds(a.id, later(41), mp.fetchImpl)).toEqual({ done: 1, retried: 0, failed: 0 });
    expect((await tenantDb(a.id).payments.latestForBooking(taken.booking.id))?.refundStatus).toBe("done");
  });

  it("a refund that keeps failing ends as failed and audited, never silent", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const { booking, providerId } = await charge(a, mp, "10:00");
    await expireHolds(a.id, later(31));
    await createBooking(a.id, bookingInput(a, "10:00", "85911112222"), later(32), false);
    mp.approve(providerId);
    await handleMercadoPagoWebhook(notification(a.id, providerId, later(40)), mp.fetchImpl);

    const broken = (async () => Response.json({ error: "internal" }, { status: 500 })) as Fetch;
    let now = later(41);
    for (let i = 0; i < MAX_REFUND_ATTEMPTS; i++) {
      await processRefunds(a.id, now, broken);
      now = later(24 * 60, now);
    }
    expect(await tenantDb(a.id).payments.latestForBooking(booking.id)).toMatchObject({ refundStatus: "failed", refundAttempts: MAX_REFUND_ATTEMPTS });
    const audits = await getDb().execute<{ n: number }>(sql`select count(*)::int as n from audit_events where shop_id = ${a.id} and action = 'payment.refund_failed'`);
    expect(audits.rows[0]?.n).toBe(1);
  });

  it("an amount different from the local charge confirms nothing", async () => {
    const a = await agendaShop("a", { deposit: true });
    await connect(a, "tok-a");
    const mp = fakeProvider("tok-a");
    const { booking, providerId } = await charge(a, mp, "10:00");
    mp.approve(providerId);
    mp.charges.get(providerId)!.transaction_amount = 1;
    expect((await handleMercadoPagoWebhook(notification(a.id, providerId, later(5)), mp.fetchImpl)).code).toBe("mismatch");
    expect((await tenantDb(a.id).booking.findById(booking.id))?.state).toBe("pending_payment");
  });
});

describe("Mercado Pago connection (OAuth)", () => {
  const tokenFetch = (liveMode: boolean) =>
    (async () => Response.json({ access_token: "APP_USR-novo-ficticio", refresh_token: "TG-ficticio", expires_in: 15_552_000, user_id: 42, live_mode: liveMode })) as Fetch;

  it("finishes only for the owner session that started it (no code swap into another shop)", async () => {
    const a = await agendaShop("a", { deposit: true });
    const b = await agendaShop("b", { deposit: true });
    const state = signState({ shopId: a.id, userId: a.owner.userId, expiresAt: later(10).getTime() }, KEY);
    expect(await finishConnection(b.owner, { state, code: "abc", now: NOW }, tokenFetch(false))).toEqual({ ok: false, error: "invalid_state" });
    expect(await finishConnection(a.barber, { state, code: "abc", now: NOW }, tokenFetch(false))).toEqual({ ok: false, error: "invalid_state" });
    expect(await finishConnection(a.owner, { state, code: "abc", now: later(11) }, tokenFetch(false))).toEqual({ ok: false, error: "invalid_state" });
    expect(await tenantDb(b.id).payments.activeAccount()).toBeNull();

    expect(await finishConnection(a.owner, { state, code: "abc", now: NOW }, tokenFetch(false))).toEqual({ ok: true });
    const account = await tenantDb(a.id).payments.activeAccount();
    expect(account).toMatchObject({ liveMode: "sandbox", providerUserId: "42", connectedBy: a.owner.userId });
    expect(account!.accessTokenEnc).not.toContain("APP_USR");
    expect(await tenantDb(b.id).payments.activeAccount()).toBeNull();
  });

  it("refuses a live account while the platform is in sandbox", async () => {
    const a = await agendaShop("a", { deposit: true });
    const state = signState({ shopId: a.id, userId: a.owner.userId, expiresAt: later(10).getTime() }, KEY);
    expect(await finishConnection(a.owner, { state, code: "abc", now: NOW }, tokenFetch(true))).toEqual({ ok: false, error: "wrong_mode" });
    expect(await tenantDb(a.id).payments.activeAccount()).toBeNull();
  });
});
