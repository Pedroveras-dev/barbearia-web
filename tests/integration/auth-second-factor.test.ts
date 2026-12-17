import { randomBytes } from "node:crypto";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { login, loginWithCode } from "@/server/auth/login";
import { confirmEnrollment, disableSecondFactor, secondFactorState, startEnrollment } from "@/server/auth/second-factor";
import { checkSession } from "@/server/auth/sessions";
import { createBarber } from "@/server/auth/staff";
import { base32Decode, hotp, stepAt } from "@/server/auth/totp";
import { getDb } from "@/server/db/client";

import { minutes, shopWithOwner, signIn, T0, type TestShop } from "./auth-fixtures";

// Test-only key generated at runtime (no secret literal committed); read lazily by getAuthConfig.
process.env.AUTH_SECOND_FACTOR_KEY = randomBytes(32).toString("hex");

const codeFor = (secret: string, at: Date, drift = 0) => hotp(base32Decode(secret)!, stepAt(at) + drift);

/** Owner with two-step verification on; returns the app secret and the recovery codes. */
async function ownerWith2fa(shop: TestShop) {
  const { session } = await signIn(shop.id, shop.owner, shop.ownerPassword);
  const started = await startEnrollment(session, T0);
  if (!started.ok) throw new Error(started.error.code);
  const confirmed = await confirmEnrollment(session, codeFor(started.data.secret, T0), T0);
  if (!confirmed.ok) throw new Error(confirmed.error.code);
  return { session, secret: started.data.secret, recoveryCodes: confirmed.data.recoveryCodes };
}

async function passwordStep(shop: TestShop, at: Date) {
  const result = await login({ shopId: shop.id, username: shop.owner, password: shop.ownerPassword, now: at });
  if (!result.ok || !("challenge" in result.data)) throw new Error("expected a challenge");
  return result.data.challenge;
}

describe("owner two-step verification (item 22, real PostgreSQL)", () => {
  it("enrollment: pending until a valid code, then on, with 10 recovery codes and an audit entry", async () => {
    const a = await shopWithOwner("a");
    const { session } = await signIn(a.id, a.owner, a.ownerPassword);
    expect(await secondFactorState(session)).toBe("off");
    const started = await startEnrollment(session, T0);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(await secondFactorState(session)).toBe("pending");
    expect((await confirmEnrollment(session, "000000", T0)).ok).toBe(false);
    const confirmed = await confirmEnrollment(session, codeFor(started.data.secret, T0), T0);
    expect(confirmed.ok && confirmed.data.recoveryCodes).toHaveLength(10);
    expect(await secondFactorState(session)).toBe("on");
    const stored = await getDb().execute(sql`select secret_enc from user_second_factors`);
    expect(JSON.stringify(stored.rows)).not.toContain(started.data.secret);
    const audit = await getDb().execute(sql`select action from audit_events where action like 'second_factor.%'`);
    expect(audit.rows).toEqual([{ action: "second_factor.enabled" }]);
  });

  it("a barber cannot turn it on", async () => {
    const a = await shopWithOwner("a");
    const { session } = await signIn(a.id, a.owner, a.ownerPassword);
    const barber = await createBarber(session, "barbeiro", T0);
    expect(barber.ok).toBe(true);
    if (!barber.ok) return;
    const barberSession = { ...session, userId: barber.data.userId, username: "barbeiro", role: "barber" as const };
    expect(await startEnrollment(barberSession, T0)).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("login: the password alone gives no session; the code does, once", async () => {
    const a = await shopWithOwner("a");
    const { secret } = await ownerWith2fa(a);
    const at = minutes(10);
    const challenge = await passwordStep(a, at);
    expect(await getDb().execute(sql`select count(*)::int as n from sessions where revoked_at is null`)).toMatchObject({ rows: [{ n: 1 }] });

    expect(await loginWithCode({ shopId: a.id, challenge, code: "123456", now: at })).toMatchObject({ ok: false, error: { code: "invalid_code" } });
    const ok = await loginWithCode({ shopId: a.id, challenge, code: codeFor(secret, at), now: at });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect((await checkSession(ok.data.token, a.id, at, { touch: false })).status).toBe("valid");
    // Same challenge again, or the same code on a new challenge: refused.
    expect(await loginWithCode({ shopId: a.id, challenge, code: codeFor(secret, at), now: at })).toMatchObject({ ok: false, error: { code: "expired" } });
    const second = await passwordStep(a, at);
    expect(await loginWithCode({ shopId: a.id, challenge: second, code: codeFor(secret, at), now: at })).toMatchObject({ ok: false, error: { code: "invalid_code" } });
    // The next step's code (clock drift of +30 s) works.
    expect((await loginWithCode({ shopId: a.id, challenge: second, code: codeFor(secret, at, 1), now: at })).ok).toBe(true);
  });

  it("three wrong codes, or five minutes, end the challenge", async () => {
    const a = await shopWithOwner("a");
    const { secret } = await ownerWith2fa(a);
    const at = minutes(20);
    const challenge = await passwordStep(a, at);
    for (const code of ["111111", "222222"]) expect((await loginWithCode({ shopId: a.id, challenge, code, now: at })).ok).toBe(false);
    expect(await loginWithCode({ shopId: a.id, challenge, code: "333333", now: at })).toMatchObject({ error: { code: "expired" } });
    expect(await loginWithCode({ shopId: a.id, challenge, code: codeFor(secret, at), now: at })).toMatchObject({ error: { code: "expired" } });

    const late = await passwordStep(a, minutes(30));
    const after = minutes(35, minutes(30.01));
    expect(await loginWithCode({ shopId: a.id, challenge: late, code: codeFor(secret, after), now: after })).toMatchObject({ error: { code: "expired" } });
  });

  it("a challenge of shop A is worthless on shop B", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    const { secret } = await ownerWith2fa(a);
    const challenge = await passwordStep(a, minutes(10));
    expect(await loginWithCode({ shopId: b.id, challenge, code: codeFor(secret, minutes(10)), now: minutes(10) })).toMatchObject({ error: { code: "expired" } });
  });

  it("each recovery code works once; turning it off needs a code", async () => {
    const a = await shopWithOwner("a");
    const { session, recoveryCodes } = await ownerWith2fa(a);
    const code = recoveryCodes[0]!;
    const first = await passwordStep(a, minutes(10));
    expect((await loginWithCode({ shopId: a.id, challenge: first, code: code.toUpperCase(), now: minutes(10) })).ok).toBe(true);
    const again = await passwordStep(a, minutes(11));
    expect(await loginWithCode({ shopId: a.id, challenge: again, code, now: minutes(11) })).toMatchObject({ error: { code: "invalid_code" } });

    expect(await disableSecondFactor(session, "000000", minutes(12))).toMatchObject({ ok: false, error: { code: "invalid_code" } });
    expect((await disableSecondFactor(session, recoveryCodes[1]!, minutes(12))).ok).toBe(true);
    expect(await secondFactorState(session)).toBe("off");
    const plain = await login({ shopId: a.id, username: a.owner, password: a.ownerPassword, now: minutes(13) });
    expect(plain.ok && "token" in plain.data).toBe(true);
  });
});
