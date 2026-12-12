import { oauthCallbackResponse } from "@/features/payments";

/** GET /api/pagamentos/retorno — Mercado Pago OAuth callback (static redirect URI on the platform host). */
export async function GET(request: Request) {
  return oauthCallbackResponse(request);
}
