import "server-only";

import { and, eq } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { appendAudit } from "@/server/auth/audit";
import { normalizeUsername } from "@/server/auth/credentials";
import { issuePasswordToken } from "@/server/auth/password-tokens";
import { fail, type Result } from "@/server/auth/types";

import { createShop, findShopBySlug, type PlatformShop } from "./shops";

/**
 * Platform operations run by the team (CLI), never by shop users. They print
 * a one-time code once; it must be delivered only through the channel
 * verified at onboarding and never logged, stored in tickets or committed.
 */
type IssuedCode = { token: string; expiresAt: Date };

class Rollback extends Error {
  constructor(readonly error: { code: "invalid_input" | "slug_taken"; message: string }) {
    super(error.code);
  }
}

/** Shop + first owner (without password) + setup code, in one transaction. */
export async function onboardShop(
  input: { slug?: string; name?: string; ownerUsername?: string; operator?: string },
  now: Date,
): Promise<Result<{ shop: PlatformShop; ownerUsername: string } & IssuedCode, "invalid_input" | "slug_taken">> {
  const ownerUsername = normalizeUsername(input.ownerUsername ?? "");
  const operator = input.operator?.trim();
  if (!ownerUsername) return fail("invalid_input", "owner: usuário inválido (3–32: a-z, 0-9, . _ -)");
  if (!operator) return fail("invalid_input", "operator: informe quem executa a operação");

  try {
    const data = await getDb().transaction(async (tx) => {
      const created = await createShop({ slug: input.slug, name: input.name }, tx);
      if (!created.ok) throw new Rollback(created.error);
      const shop = created.data;
      const [owner] = await tx
        .insert(users)
        .values({ shopId: shop.id, username: ownerUsername, role: "owner", createdAt: now, updatedAt: now })
        .returning({ id: users.id });
      if (!owner) throw new Error("Insert returned no row");
      const code = await issuePasswordToken(tx, { shopId: shop.id, userId: owner.id, purpose: "setup", now });
      await appendAudit(tx, { shopId: shop.id, actor: { type: "operator", label: operator }, action: "shop.onboarded", targetUserId: owner.id, at: now });
      await appendAudit(tx, { shopId: shop.id, actor: { type: "operator", label: operator }, action: "password_token.issued", targetUserId: owner.id, reason: "setup", at: now });
      return { shop, ownerUsername, ...code };
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof Rollback) return { ok: false, error: error.error };
    throw error;
  }
}

/**
 * Manual owner recovery (Phase 1). The operator has already confirmed the
 * owner's identity through the channel verified at onboarding; that and the
 * reason go to the audit trail, never the code itself.
 */
export async function issueOwnerRecovery(
  input: { shopSlug?: string; username?: string; operator?: string; reason?: string; confirmedVia?: string },
  now: Date,
): Promise<Result<IssuedCode, "invalid_input" | "not_found">> {
  const operator = input.operator?.trim();
  const reason = input.reason?.trim();
  const confirmedVia = input.confirmedVia?.trim();
  if (!operator || !reason || !confirmedVia) {
    return fail("invalid_input", "operator, reason e confirmed-via são obrigatórios");
  }
  const shop = input.shopSlug ? await findShopBySlug(input.shopSlug) : null;
  const username = normalizeUsername(input.username ?? "");
  if (!shop || !username) return fail("not_found", "Dono ativo não encontrado");

  const [owner] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.shopId, shop.id), eq(users.username, username), eq(users.role, "owner"), eq(users.active, true)));
  if (!owner) return fail("not_found", "Dono ativo não encontrado");

  const code = await getDb().transaction(async (tx) => {
    const issued = await issuePasswordToken(tx, { shopId: shop.id, userId: owner.id, purpose: "recovery", now });
    await appendAudit(tx, {
      shopId: shop.id,
      actor: { type: "operator", label: operator },
      action: "password_token.issued",
      targetUserId: owner.id,
      reason: `recovery; motivo: ${reason}; titularidade confirmada por: ${confirmedVia}`,
      at: now,
    });
    return issued;
  });
  return { ok: true, data: code };
}
