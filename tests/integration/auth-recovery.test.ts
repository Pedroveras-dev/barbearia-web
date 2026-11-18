import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { login } from "@/server/auth/login";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { checkSession } from "@/server/auth/sessions";
import { getDb } from "@/server/db/client";
import { issueOwnerRecovery, onboardShop } from "@/server/platform/onboarding";

import { minutes, shopWithOwner, signIn, T0, testPassword } from "./auth-fixtures";

const operator = { operator: "Operadora Teste", reason: "dono esqueceu a senha", confirmedVia: "ligação ao telefone do contrato" };

async function recoveryFor(slug: string, now = T0) {
  const issued = await issueOwnerRecovery({ shopSlug: slug, username: "dono", ...operator }, now);
  if (!issued.ok) throw new Error(issued.error.code);
  return issued.data;
}

describe("manual owner recovery (real PostgreSQL)", () => {
  it("requires operator, reason and how ownership was confirmed", async () => {
    await shopWithOwner("a");
    for (const missing of ["operator", "reason", "confirmedVia"] as const) {
      const input = { shopSlug: "a", username: "dono", ...operator, [missing]: " " };
      expect((await issueOwnerRecovery(input, T0)).error?.code).toBe("invalid_input");
    }
    expect((await issueOwnerRecovery({ shopSlug: "a", username: "outro", ...operator }, T0)).error?.code).toBe("not_found");
  });

  it("sets the new password, revokes old sessions, clears the lock and audits without the code", async () => {
    const a = await shopWithOwner("a");
    const old = await signIn(a.id, "dono", a.ownerPassword);
    for (let i = 0; i < 5; i++) await login({ shopId: a.id, username: "dono", password: "tentativa errada bem longa", now: T0 });
    const code = await recoveryFor("a");
    const newPassword = testPassword();

    expect(await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: code.token, newPassword, now: minutes(1) })).toEqual({
      ok: true,
      data: { username: "dono" },
    });
    expect((await checkSession(old.token, a.id, minutes(1), { touch: false })).status).toBe("ended");
    expect((await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: minutes(2) })).ok).toBe(false);
    expect((await login({ shopId: a.id, username: "dono", password: newPassword, now: minutes(2) })).ok).toBe(true);

    const audit = await getDb().execute(sql`select actor_type, actor_label, action, reason from audit_events where action in ('password_token.issued', 'password.recovered') and reason is distinct from 'setup'`);
    expect(audit.rows).toEqual([
      { actor_type: "operator", actor_label: "Operadora Teste", action: "password_token.issued", reason: expect.stringContaining("ligação ao telefone do contrato") },
      { actor_type: "user", actor_label: null, action: "password.recovered", reason: null },
    ]);
    const everything = JSON.stringify((await getDb().execute(sql`select * from audit_events`)).rows);
    expect(everything).not.toContain(code.token);
    const stored = await getDb().execute(sql`select token_hash from password_tokens`);
    expect(JSON.stringify(stored.rows)).not.toContain(code.token);
  });

  it("rejects an expired code (valid for 15 min, expired at exactly 15:00)", async () => {
    const a = await shopWithOwner("a");
    const code = await recoveryFor("a");
    const attempt = (at: Date) => setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: code.token, newPassword: testPassword(), now: at });
    expect((await attempt(minutes(15))).error?.code).toBe("invalid_token");
    expect((await attempt(minutes(14.99))).ok).toBe(true);
  });

  it("is single-use, also under concurrency", async () => {
    const a = await shopWithOwner("a");
    const code = await recoveryFor("a");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: code.token, newPassword: testPassword(), now: T0 })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => r.error?.code === "invalid_token")).toHaveLength(4);
  });

  it("a code of shop A does nothing on shop B and stays usable on A", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    const code = await recoveryFor("a");
    expect((await setPasswordWithToken({ shopId: b.id, shopSlug: "b", token: code.token, newPassword: testPassword(), now: T0 })).error?.code).toBe("invalid_token");
    expect((await login({ shopId: b.id, username: "dono", password: b.ownerPassword, now: T0 })).ok).toBe(true);
    expect((await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: code.token, newPassword: testPassword(), now: T0 })).ok).toBe(true);
  });

  it("a new code revokes the previous one; a weak password does not spend the code", async () => {
    const a = await shopWithOwner("a");
    const first = await recoveryFor("a");
    const second = await recoveryFor("a");
    expect((await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: first.token, newPassword: testPassword(), now: T0 })).error?.code).toBe("invalid_token");
    expect((await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: second.token, newPassword: "curta", now: T0 })).error?.code).toBe("too_short");
    expect((await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: second.token, newPassword: "dono é o melhor barbeiro", now: T0 })).error?.code).toBe("contains_context");
    expect((await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: second.token, newPassword: testPassword(), now: T0 })).ok).toBe(true);
  });
});

describe("technical onboarding", () => {
  it("creates shop, owner without password and a setup code atomically", async () => {
    const result = await onboardShop({ slug: "nova", name: "Nova (fictícia)", ownerUsername: "Dona.Maria", operator: "teste" }, T0);
    expect(result.ok && result.data.ownerUsername).toBe("dona.maria");
    expect((await login({ shopId: result.ok ? result.data.shop.id : (null as never), username: "dona.maria", password: "qualquer senha longa demais", now: T0 })).ok).toBe(false);

    const duplicate = await onboardShop({ slug: "nova", name: "Outra", ownerUsername: "dono", operator: "teste" }, T0);
    expect(duplicate.error?.code).toBe("slug_taken");
    const shops = await getDb().execute(sql`select count(*)::int as n from shops`);
    const owners = await getDb().execute(sql`select count(*)::int as n from users`);
    expect([shops.rows[0], owners.rows[0]]).toEqual([{ n: 1 }, { n: 1 }]);
  });
});
