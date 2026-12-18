import { z } from "zod";

// Bounded sizes; the rules themselves run on the server (server/customer-auth).
export const RETURN_TO = ["/reservar", "/minhas-reservas"] as const;
export type ReturnTo = (typeof RETURN_TO)[number];
const volta = z.enum(RETURN_TO).catch("/reservar");

export const customerLoginSchema = z.object({ telefone: z.string().max(40), senha: z.string().max(1024), volta });
export const customerRegisterSchema = z.object({ nome: z.string().max(200), telefone: z.string().max(40), senha: z.string().max(1024), confirmacao: z.string().max(1024), volta });
export const customerResetSchema = z.object({ telefone: z.string().max(40), codigo: z.string().max(40), senha: z.string().max(1024), confirmacao: z.string().max(1024) });
export const customerCodeSchema = z.object({ telefone: z.string().max(40) });

/** Only these paths are followed after signing in: never an address from the browser. */
export function returnTo(value: unknown): ReturnTo {
  return volta.parse(value);
}

export type Navigate = { ok: true; data: { redirectTo: string } } | { ok: false; error: { code: string; message: string } } | null;
export type IssuedCode = { ok: true; data: { code: string; phone: string } } | { ok: false; error: { code: string; message: string } } | null;
