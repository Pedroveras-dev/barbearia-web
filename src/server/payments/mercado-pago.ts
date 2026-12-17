import "server-only";

import { z } from "zod";

/**
 * Mercado Pago HTTP adapter (Payments API v1 and OAuth), per the official
 * reference read on 12/12/2026: POST /v1/payments and /v1/payments/{id}/refunds
 * with X-Idempotency-Key; GET /v1/payments/{id}; POST /oauth/token. Amounts
 * cross this boundary in cents and are converted to reais only here.
 * Never logs tokens or payer data. `fetchImpl` is injectable for tests.
 */
const API = "https://api.mercadopago.com";
const AUTH = "https://auth.mercadopago.com/authorization";
const TIMEOUT_MS = 10_000;

export type Fetch = typeof fetch;
export class ProviderError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`mercado_pago_${status}_${code}`);
    this.name = "ProviderError";
  }
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().int().positive(),
  user_id: z.union([z.number(), z.string()]).transform(String),
  live_mode: z.boolean().optional(),
});
export type ProviderTokens = { accessToken: string; refreshToken: string | null; expiresInSeconds: number; userId: string; liveMode: boolean };

const paymentResponse = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  status: z.string(),
  status_detail: z.string().nullish(),
  transaction_amount: z.number(),
  external_reference: z.string().nullish(),
  date_approved: z.string().nullish(),
  point_of_interaction: z.object({ transaction_data: z.object({ qr_code: z.string().nullish() }).nullish() }).nullish(),
});
export type ProviderPayment = { id: string; status: string; amountCents: number; externalReference: string | null; approvedAt: Date | null; qrCode: string | null };

const toCents = (reais: number) => Math.round(reais * 100);
const toReais = (cents: number) => Number((cents / 100).toFixed(2));

async function call(fetchImpl: Fetch, path: string, init: RequestInit): Promise<unknown> {
  const response = await fetchImpl(`${API}${path}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { error?: unknown; cause?: { code?: unknown }[] } | null)?.cause?.[0]?.code ?? (body as { error?: unknown } | null)?.error ?? "erro";
    throw new ProviderError(response.status, String(code).slice(0, 40));
  }
  return body;
}

const mapPayment = (raw: unknown): ProviderPayment => {
  const p = paymentResponse.parse(raw);
  return {
    id: p.id,
    status: p.status,
    amountCents: toCents(p.transaction_amount),
    externalReference: p.external_reference ?? null,
    approvedAt: p.date_approved ? new Date(p.date_approved) : null,
    qrCode: p.point_of_interaction?.transaction_data?.qr_code ?? null,
  };
};

export function authorizationUrl(input: { clientId: string; redirectUri: string; state: string }): string {
  const url = new URL(AUTH);
  url.search = new URLSearchParams({ client_id: input.clientId, response_type: "code", platform_id: "mp", state: input.state, redirect_uri: input.redirectUri }).toString();
  return url.toString();
}

async function token(fetchImpl: Fetch, body: Record<string, string>): Promise<ProviderTokens> {
  const raw = await call(fetchImpl, "/oauth/token", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  const t = tokenResponse.parse(raw);
  return { accessToken: t.access_token, refreshToken: t.refresh_token ?? null, expiresInSeconds: t.expires_in, userId: t.user_id, liveMode: t.live_mode ?? false };
}

export function exchangeCode(fetchImpl: Fetch, input: { clientId: string; clientSecret: string; code: string; redirectUri: string }) {
  return token(fetchImpl, { grant_type: "authorization_code", client_id: input.clientId, client_secret: input.clientSecret, code: input.code, redirect_uri: input.redirectUri });
}

export function refreshTokens(fetchImpl: Fetch, input: { clientId: string; clientSecret: string; refreshToken: string }) {
  return token(fetchImpl, { grant_type: "refresh_token", client_id: input.clientId, client_secret: input.clientSecret, refresh_token: input.refreshToken });
}

/**
 * Pix charge on the SHOP's account. `expiresAt` is the real expiry of the
 * charge at the provider (date_of_expiration), equal to the local hold: the
 * QR code is not merely hidden. The payer e-mail is required by the API; the
 * shop's customers are not asked for one, so a per-booking address on the
 * platform's reserved domain is used (to confirm with Mercado Pago).
 */
export async function createPixPayment(
  fetchImpl: Fetch,
  input: { accessToken: string; idempotencyKey: string; amountCents: number; description: string; externalReference: string; payerEmail: string; expiresAt: Date; notificationUrl: string },
): Promise<ProviderPayment> {
  const raw = await call(fetchImpl, "/v1/payments", {
    method: "POST",
    headers: { authorization: `Bearer ${input.accessToken}`, "content-type": "application/json", "x-idempotency-key": input.idempotencyKey },
    body: JSON.stringify({
      transaction_amount: toReais(input.amountCents),
      payment_method_id: "pix",
      description: input.description.slice(0, 120),
      external_reference: input.externalReference,
      notification_url: input.notificationUrl,
      date_of_expiration: formatExpiration(input.expiresAt),
      payer: { email: input.payerEmail },
    }),
  });
  return mapPayment(raw);
}

export async function getPayment(fetchImpl: Fetch, accessToken: string, paymentId: string): Promise<ProviderPayment> {
  if (!/^\d{1,20}$/.test(paymentId)) throw new ProviderError(400, "id_invalido");
  return mapPayment(await call(fetchImpl, `/v1/payments/${paymentId}`, { headers: { authorization: `Bearer ${accessToken}` } }));
}

/** Full refund without `amount`; partial with `amount` in reais. Idempotent by key (retries reuse it). */
export async function refundPayment(fetchImpl: Fetch, input: { accessToken: string; paymentId: string; idempotencyKey: string; amountCents: number | null }): Promise<void> {
  await call(fetchImpl, `/v1/payments/${input.paymentId}/refunds`, {
    method: "POST",
    headers: { authorization: `Bearer ${input.accessToken}`, "content-type": "application/json", "x-idempotency-key": input.idempotencyKey },
    body: JSON.stringify(input.amountCents === null ? {} : { amount: toReais(input.amountCents) }),
  });
}

/** "2026-12-14T09:30:00.000-03:00" (Fortaleza offset, as in the reference example). */
export function formatExpiration(at: Date): string {
  const local = new Date(at.getTime() - 3 * 3600_000);
  return `${local.toISOString().slice(0, 23)}-03:00`;
}
