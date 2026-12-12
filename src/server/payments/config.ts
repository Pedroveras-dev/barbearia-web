import "server-only";

import { z } from "zod";

/**
 * Pix through Mercado Pago (guide: OAuth per shop; the platform never holds
 * the money). Every value is a server secret or URL of the platform's
 * Mercado Pago application. Without them payments are OFF: bookings are
 * taken without a deposit, never with a simulated charge.
 */
const schema = z.object({
  MP_CLIENT_ID: z.string().min(1),
  MP_CLIENT_SECRET: z.string().min(1),
  /** Static callback registered in the Mercado Pago application (platform host). */
  MP_REDIRECT_URI: z.string().url(),
  /** Webhook secret of the Mercado Pago application ("Suas integrações > Webhooks"). */
  MP_WEBHOOK_SECRET: z.string().min(16),
  /** 32 bytes in hex: encrypts the shops' tokens (AES-256-GCM). Generate with `openssl rand -hex 32`. */
  PAYMENTS_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
  /** sandbox (default) | live — live only after the joint backup/restore phase (team plan). */
  PAYMENTS_MODE: z.enum(["sandbox", "live"]).default("sandbox"),
});

export type PaymentsConfig = z.infer<typeof schema>;

export function getPaymentsConfig(env: NodeJS.ProcessEnv = process.env): PaymentsConfig | null {
  const parsed = schema.safeParse(env);
  return parsed.success ? parsed.data : null;
}
