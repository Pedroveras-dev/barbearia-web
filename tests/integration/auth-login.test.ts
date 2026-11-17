import { describe, expect, it } from "vitest";

import { login } from "@/server/auth/login";
import { checkSession } from "@/server/auth/sessions";
import { createBarber, deactivateUser } from "@/server/auth/staff";
import { setPasswordWithToken } from "@/server/auth/password-tokens";

import { minutes, shopWithOwner, signIn, T0, testPassword } from "./auth-fixtures";

const GENERIC = "Usuário ou senha incorretos.";

describe("login (real PostgreSQL)", () => {
  it("accepts the right password and creates a session bound to user and shop", async () => {
    const a = await shopWithOwner("a");
    const { session } = await signIn(a.id, "  DONO ", a.ownerPassword);
    expect(session).toMatchObject({ shopId: a.id, username: "dono", role: "owner" });
  });

  it("answers wrong password, unknown user, deactivated user and pending password identically", async () => {
    const a = await shopWithOwner("a");
    const { session: owner } = await signIn(a.id, "dono", a.ownerPassword);
    const pending = await createBarber(owner, "sem-senha", T0);
    if (!pending.ok) throw new Error("setup");

    const deactivatedPassword = testPassword();
    const barber = await createBarber(owner, "inativo", T0);
    if (!barber.ok) throw new Error("setup");
    await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: barber.data.token, newPassword: deactivatedPassword, now: T0 });
    await deactivateUser(owner, barber.data.userId, T0);

    for (const [username, password] of [
      ["dono", "senha errada mas longa o bastante"],
      ["ninguem", "senha qualquer longa o bastante"],
      ["inativo", deactivatedPassword],
      ["sem-senha", "senha qualquer longa o bastante"],
      ["x", "y"],
    ]) {
      const result = await login({ shopId: a.id, username, password, now: T0 });
      expect(result).toEqual({ ok: false, error: { code: "invalid_credentials", message: GENERIC } });
    }
  });

  it("keeps the same username independent per shop", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    expect((await login({ shopId: a.id, username: "dono", password: b.ownerPassword, now: T0 })).ok).toBe(false);
    expect((await login({ shopId: b.id, username: "dono", password: b.ownerPassword, now: T0 })).ok).toBe(true);
  });

  it("revokes the session the browser already carried (fixation)", async () => {
    const a = await shopWithOwner("a");
    const first = await signIn(a.id, "dono", a.ownerPassword);
    const second = await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: T0, previousToken: first.token });
    expect(second.ok).toBe(true);
    expect(await checkSession(first.token, a.id, T0, { touch: false })).toEqual({ status: "ended", reason: "revoked" });
  });
});

describe("login throttling: 5 failures in 15 min → 15 min suspension", () => {
  const fail = (shopId: Parameters<typeof login>[0]["shopId"], username: string, at: Date) =>
    login({ shopId, username, password: "senha errada mas longa o bastante", now: at });

  it("locks after the 5th failure, even for the right password, without extending the lock", async () => {
    const a = await shopWithOwner("a");
    for (let i = 0; i < 5; i++) expect((await fail(a.id, "dono", minutes(i))).error?.code).toBe("invalid_credentials");

    expect((await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: minutes(5) })).error?.code).toBe("locked");
    for (let i = 6; i < 18; i++) expect((await fail(a.id, "dono", minutes(i))).error?.code).toBe("locked");
    // Lock started at the 5th failure (minute 4): free again at minute 19 exactly.
    expect((await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: minutes(18.99) })).error?.code).toBe("locked");
    expect((await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: minutes(19) })).ok).toBe(true);
  });

  it("starts a new window after 15 min without reaching the limit", async () => {
    const a = await shopWithOwner("a");
    for (let i = 0; i < 4; i++) await fail(a.id, "dono", minutes(i));
    for (let i = 0; i < 4; i++) expect((await fail(a.id, "dono", minutes(15 + i))).error?.code).toBe("invalid_credentials");
    expect((await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: minutes(19) })).ok).toBe(true);
  });

  it("treats unknown identifiers the same way (no enumeration)", async () => {
    const a = await shopWithOwner("a");
    for (let i = 0; i < 5; i++) expect((await fail(a.id, "fantasma", T0)).error?.code).toBe("invalid_credentials");
    expect((await fail(a.id, "fantasma", T0)).error?.code).toBe("locked");
  });

  it("is scoped to (shop, identifier) and never revokes existing sessions", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    const existing = await signIn(a.id, "dono", a.ownerPassword);
    for (let i = 0; i < 6; i++) await fail(a.id, "dono", T0);
    expect((await checkSession(existing.token, a.id, T0, { touch: false })).status).toBe("valid");
    expect((await login({ shopId: b.id, username: "dono", password: b.ownerPassword, now: T0 })).ok).toBe(true);
  });

  it("holds under concurrency: 20 parallel attempts verify at most 5 passwords", async () => {
    const a = await shopWithOwner("a");
    const results = await Promise.all(Array.from({ length: 20 }, () => fail(a.id, "dono", T0)));
    const codes = results.map((result) => result.error?.code);
    expect(codes.filter((code) => code === "invalid_credentials")).toHaveLength(5);
    expect(codes.filter((code) => code === "locked")).toHaveLength(15);
    expect((await login({ shopId: a.id, username: "dono", password: a.ownerPassword, now: T0 })).error?.code).toBe("locked");
  });
});
