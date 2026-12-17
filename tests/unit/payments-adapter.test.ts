import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret, signState, verifyMercadoPagoSignature, verifyState } from "@/server/payments/crypto";
import { authorizationUrl, createPixPayment, formatExpiration, getPayment, ProviderError, refundPayment, type Fetch } from "@/server/payments/mercado-pago";

// Fictitious values, for tests only.
const KEY = "0".repeat(63) + "1";
const OTHER_KEY = "f".repeat(64);
const SHOP_A = "00000000-0000-4000-8000-00000000000a";
const SHOP_B = "00000000-0000-4000-8000-00000000000b";
const SECRET = "segredo-de-teste-webhook";
const now = new Date("2026-12-14T11:00:00Z");

describe("token encryption", () => {
  it("round-trips and never stores the plain token", () => {
    const sealed = encryptSecret("APP_USR-ficticio", KEY, SHOP_A);
    expect(sealed).not.toContain("APP_USR");
    expect(decryptSecret(sealed, KEY, SHOP_A)).toBe("APP_USR-ficticio");
  });

  it("is bound to the shop and the key: another shop's row or key fails", () => {
    const sealed = encryptSecret("APP_USR-ficticio", KEY, SHOP_A);
    expect(() => decryptSecret(sealed, KEY, SHOP_B)).toThrow();
    expect(() => decryptSecret(sealed, OTHER_KEY, SHOP_A)).toThrow();
  });

  it("rejects tampering", () => {
    const sealed = encryptSecret("APP_USR-ficticio", KEY, SHOP_A);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("outro", "utf8").toString("base64url");
    expect(() => decryptSecret(parts.join("."), KEY, SHOP_A)).toThrow();
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("x", KEY, SHOP_A)).not.toBe(encryptSecret("x", KEY, SHOP_A));
  });
});

describe("OAuth state", () => {
  const data = { shopId: SHOP_A, userId: "00000000-0000-4000-8000-0000000000aa", expiresAt: now.getTime() + 600_000 };

  it("verifies until it expires", () => {
    const state = signState(data, KEY);
    expect(verifyState(state, KEY, now)).toEqual({ shopId: SHOP_A, userId: data.userId });
    expect(verifyState(state, KEY, new Date(data.expiresAt + 1))).toBeNull();
  });

  it("rejects a forged shop or another key", () => {
    const state = signState(data, KEY);
    const [payload, mac] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload!, "base64url").toString()), shopId: SHOP_B })).toString("base64url");
    expect(verifyState(`${forged}.${mac}`, KEY, now)).toBeNull();
    expect(verifyState(state, OTHER_KEY, now)).toBeNull();
    expect(verifyState("lixo", KEY, now)).toBeNull();
  });
});

describe("webhook signature (x-signature)", () => {
  const ts = String(Math.floor(now.getTime() / 1000));
  const sign = (manifest: string) => createHmac("sha256", SECRET).update(manifest).digest("hex");
  const valid = `ts=${ts},v1=${sign(`id:123456;request-id:req-1;ts:${ts};`)}`;

  it("accepts the signed manifest", () => {
    expect(verifyMercadoPagoSignature({ header: valid, requestId: "req-1", dataId: "123456", secret: SECRET, now })).toBe(true);
  });

  it("rejects another payment id, request id, secret or a missing header", () => {
    expect(verifyMercadoPagoSignature({ header: valid, requestId: "req-1", dataId: "999", secret: SECRET, now })).toBe(false);
    expect(verifyMercadoPagoSignature({ header: valid, requestId: "req-2", dataId: "123456", secret: SECRET, now })).toBe(false);
    expect(verifyMercadoPagoSignature({ header: valid, requestId: "req-1", dataId: "123456", secret: "outro-segredo-qualquer", now })).toBe(false);
    expect(verifyMercadoPagoSignature({ header: null, requestId: "req-1", dataId: "123456", secret: SECRET, now })).toBe(false);
    expect(verifyMercadoPagoSignature({ header: "ts=1,v1=zz", requestId: "req-1", dataId: "123456", secret: SECRET, now })).toBe(false);
  });

  it("rejects a replay outside the tolerance", () => {
    const later = new Date(now.getTime() + 601_000);
    expect(verifyMercadoPagoSignature({ header: valid, requestId: "req-1", dataId: "123456", secret: SECRET, now: later })).toBe(false);
  });
});

type Call = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown, calls: Call[] = []): Fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as Fetch;
}

describe("Mercado Pago adapter (mocked HTTP)", () => {
  it("builds the consent URL with the signed state", () => {
    const url = new URL(authorizationUrl({ clientId: "123", redirectUri: "https://barbearia.test/api/pagamentos/retorno", state: "abc" }));
    expect(url.origin).toBe("https://auth.mercadopago.com");
    expect(url.searchParams.get("state")).toBe("abc");
    expect(url.searchParams.get("response_type")).toBe("code");
  });

  it("creates the Pix charge in reais with idempotency key and expiry, and maps the answer to cents", async () => {
    const calls: Call[] = [];
    const fetchImpl = fakeFetch(201, { id: 987, status: "pending", transaction_amount: 7, external_reference: "b1", point_of_interaction: { transaction_data: { qr_code: "000201ficticio" } } }, calls);
    const result = await createPixPayment(fetchImpl, {
      accessToken: "tok",
      idempotencyKey: "reserva-b1",
      amountCents: 700,
      description: "Sinal",
      externalReference: "b1",
      payerEmail: "x@reservas.invalid",
      expiresAt: new Date("2026-12-14T12:30:00Z"),
      notificationUrl: "https://a.barbearia.test/api/webhooks/pix",
    });
    expect(result).toEqual({ id: "987", status: "pending", amountCents: 700, externalReference: "b1", approvedAt: null, qrCode: "000201ficticio" });
    const sent = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect(sent.transaction_amount).toBe(7);
    expect(sent.payment_method_id).toBe("pix");
    expect(sent.date_of_expiration).toBe("2026-12-14T09:30:00.000-03:00");
    expect((calls[0]!.init.headers as Record<string, string>)["x-idempotency-key"]).toBe("reserva-b1");
  });

  it("maps provider errors without leaking the body", async () => {
    await expect(getPayment(fakeFetch(401, { message: "invalid token", error: "unauthorized" }), "tok", "1")).rejects.toBeInstanceOf(ProviderError);
  });

  it("refuses a malformed payment id before calling", async () => {
    const calls: Call[] = [];
    await expect(getPayment(fakeFetch(200, {}, calls), "tok", "../x")).rejects.toBeInstanceOf(ProviderError);
    expect(calls).toHaveLength(0);
  });

  it("refunds in full without amount and partially with amount in reais", async () => {
    const calls: Call[] = [];
    await refundPayment(fakeFetch(201, {}, calls), { accessToken: "tok", paymentId: "1", idempotencyKey: "k", amountCents: null });
    await refundPayment(fakeFetch(201, {}, calls), { accessToken: "tok", paymentId: "1", idempotencyKey: "k", amountCents: 350 });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({});
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ amount: 3.5 });
  });

  it("formats the expiry in Fortaleza's offset", () => {
    expect(formatExpiration(new Date("2026-12-14T03:00:00Z"))).toBe("2026-12-14T00:00:00.000-03:00");
  });
});
