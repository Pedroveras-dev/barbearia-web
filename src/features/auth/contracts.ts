import { z } from "zod";

// Bounded sizes: the password policy itself runs on the server (credentials.ts).
export const loginFormSchema = z.object({
  usuario: z.string().max(200),
  senha: z.string().max(1024),
});

/** Second step: 6 digits from the app, or a recovery code (xxxxx-xxxxx). */
export const loginCodeFormSchema = z.object({ codigo: z.string().trim().min(6).max(20) });

export const setPasswordFormSchema = z.object({
  codigo: z.string().trim().max(200),
  senha: z.string().max(1024),
  confirmacao: z.string().max(1024),
});

export const createBarberFormSchema = z.object({ usuario: z.string().max(200) });
export const targetUserFormSchema = z.object({ usuarioId: z.string().max(100) });

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }
  | null;
