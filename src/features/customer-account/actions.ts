"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getRequestShop, isSameOriginMutation, requireActionSession } from "@/features/auth";
import { maskBrPhone, normalizeBrPhone } from "@/lib/br-phone";
import { withStaffLock } from "@/server/auth/staff";
import { issueResetCode, loginCustomer, registerCustomer, resetCustomerPassword } from "@/server/customer-auth/accounts";

import { customerCodeSchema, customerLoginSchema, customerRegisterSchema, customerResetSchema, type IssuedCode, type Navigate } from "./contracts";
import { readCustomerToken, writeCustomerCookie } from "./server/customer-cookie";

const BAD: Navigate = { ok: false, error: { code: "bad_request", message: "Não foi possível concluir. Recarregue a página e tente de novo." } };
const MISMATCH: Navigate = { ok: false, error: { code: "mismatch", message: "A confirmação não é igual à senha." } };

/** Same rule as the staff login (D-T20): with JavaScript the client follows `redirectTo` through the proxy. */
async function navigate(target: string): Promise<Navigate> {
  if ((await headers()).has("next-action")) return { ok: true, data: { redirectTo: target } };
  redirect(target);
}

export async function customerLoginAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return BAD;
  const shop = await getRequestShop();
  const input = customerLoginSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !input.success) return BAD;
  const result = await loginCustomer(shop.id, { phone: input.data.telefone, password: input.data.senha }, new Date(), await readCustomerToken());
  if (!result.ok) return result;
  await writeCustomerCookie(result.data.token);
  return navigate(input.data.volta);
}

export async function customerRegisterAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return BAD;
  const shop = await getRequestShop();
  const input = customerRegisterSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !input.success) return BAD;
  if (input.data.senha !== input.data.confirmacao) return MISMATCH;
  const result = await registerCustomer(shop.id, { name: input.data.nome, phone: input.data.telefone, password: input.data.senha }, new Date());
  if (!result.ok) return result;
  await writeCustomerCookie(result.data.token);
  return navigate(input.data.volta);
}

export async function customerResetAction(_prev: Navigate, formData: FormData): Promise<Navigate> {
  if (!(await isSameOriginMutation())) return BAD;
  const shop = await getRequestShop();
  const input = customerResetSchema.safeParse(Object.fromEntries(formData));
  if (!shop || !input.success) return BAD;
  if (input.data.senha !== input.data.confirmacao) return MISMATCH;
  const result = await resetCustomerPassword(shop.id, { phone: input.data.telefone, code: input.data.codigo, password: input.data.senha }, new Date());
  if (!result.ok) return result;
  await writeCustomerCookie(result.data.token);
  return navigate("/minhas-reservas");
}

/** Owner only (re-checked inside the transaction): a one-time code for a customer who forgot the password. */
export async function issueCustomerCodeAction(_prev: IssuedCode, formData: FormData): Promise<IssuedCode> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const input = customerCodeSchema.safeParse(Object.fromEntries(formData));
  const phone = input.success ? normalizeBrPhone(input.data.telefone) : null;
  if (!phone) return { ok: false, error: { code: "invalid_input", message: "Informe o telefone com DDD." } };
  const result = await withStaffLock(session, "staff.manage", (tx) => issueResetCode(tx, session.shopId, phone, new Date(), session.userId));
  if (!result.ok) return result;
  if (!result.data) return { ok: false, error: { code: "not_found", message: "Nenhuma conta de cliente com este telefone." } };
  return { ok: true, data: { code: result.data.code, phone: maskBrPhone(phone) } };
}
