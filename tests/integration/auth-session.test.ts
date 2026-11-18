import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { checkSession, revokeSessionByToken } from "@/server/auth/sessions";
import { createBarber, deactivateUser, revokeStaffSessions } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import { setPasswordWithToken } from "@/server/auth/password-tokens";

import { minutes, shopWithOwner, signIn, T0, testPassword } from "./auth-fixtures";

describe("session expiry is enforced by the server (real PostgreSQL)", () => {
  it("expires after 60 min without activity", async () => {
    const a = await shopWithOwner("a");
    const { token } = await signIn(a.id, "dono", a.ownerPassword);
    expect((await checkSession(token, a.id, minutes(59), { touch: false })).status).toBe("valid");
    expect(await checkSession(token, a.id, minutes(60), { touch: false })).toEqual({ status: "ended", reason: "idle_expired" });
  });

  it("user activity extends the idle window; polling (touch: false) does not", async () => {
    const a = await shopWithOwner("a");
    const { token } = await signIn(a.id, "dono", a.ownerPassword);
    await checkSession(token, a.id, minutes(50), { touch: true });
    expect((await checkSession(token, a.id, minutes(100), { touch: false })).status).toBe("valid");

    const polled = await signIn(a.id, "dono", a.ownerPassword);
    for (let m = 5; m < 60; m += 5) await checkSession(polled.token, a.id, minutes(m), { touch: false });
    expect((await checkSession(polled.token, a.id, minutes(60), { touch: false })).status).toBe("ended");
  });

  it("ends at 8 h after login even with continuous activity", async () => {
    const a = await shopWithOwner("a");
    const { token } = await signIn(a.id, "dono", a.ownerPassword);
    for (let m = 30; m < 480; m += 30) expect((await checkSession(token, a.id, minutes(m), { touch: true })).status).toBe("valid");
    expect(await checkSession(token, a.id, minutes(480), { touch: true })).toEqual({ status: "ended", reason: "expired" });
  });

  it("logout revokes the row: a copied cookie stops working", async () => {
    const a = await shopWithOwner("a");
    const { token } = await signIn(a.id, "dono", a.ownerPassword);
    await revokeSessionByToken(token, a.id, minutes(1), "logout");
    expect(await checkSession(token, a.id, minutes(2), { touch: true })).toEqual({ status: "ended", reason: "revoked" });
  });

  it("a session of shop A presented on shop B is foreign, never valid", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    const { token } = await signIn(a.id, "dono", a.ownerPassword);
    expect(await checkSession(token, b.id, T0, { touch: true })).toEqual({ status: "foreign" });
    expect((await checkSession(token, a.id, T0, { touch: false })).status).toBe("valid");
  });

  it("malformed or unknown tokens are simply no session", async () => {
    const a = await shopWithOwner("a");
    for (const token of [undefined, "", "x", "A".repeat(43), "' or 1=1 --".padEnd(43, "a")]) {
      expect(await checkSession(token, a.id, T0, { touch: true })).toEqual({ status: "none" });
    }
  });
});

describe("revocation and role changes apply immediately", () => {
  it("deactivating a barber or revoking their sessions ends them", async () => {
    const a = await shopWithOwner("a");
    const owner = await signIn(a.id, "dono", a.ownerPassword);
    const created = await createBarber(owner.session, "barbeiro", T0);
    if (!created.ok) throw new Error(created.error.code);
    const password = testPassword();
    await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: created.data.token, newPassword: password, now: T0 });

    const first = await signIn(a.id, "barbeiro", password);
    expect((await revokeStaffSessions(owner.session, created.data.userId, T0)).ok).toBe(true);
    expect(await checkSession(first.token, a.id, T0, { touch: false })).toEqual({ status: "ended", reason: "revoked" });

    const second = await signIn(a.id, "barbeiro", password);
    expect(await deactivateUser(owner.session, created.data.userId, T0)).toEqual({ ok: true, data: { revokedSessions: 1 } });
    expect((await checkSession(second.token, a.id, T0, { touch: false })).status).toBe("ended");
  });

  it("a demoted owner loses owner permissions on the very next check", async () => {
    const a = await shopWithOwner("a");
    const ownerA = await signIn(a.id, "dono", a.ownerPassword);
    const created = await createBarber(ownerA.session, "socio", T0);
    if (!created.ok) throw new Error(created.error.code);
    const password = testPassword();
    await setPasswordWithToken({ shopId: a.id, shopSlug: "a", token: created.data.token, newPassword: password, now: T0 });
    // Role changes are a technical operation for now (multiple owners pending a decision).
    await getDb().execute(sql`update users set role = 'owner' where id = ${created.data.userId}`);
    const partner = await signIn(a.id, "socio", password);
    expect(partner.session.role).toBe("owner");

    await getDb().execute(sql`update users set role = 'barber' where id = ${created.data.userId}`);
    const after = await checkSession(partner.token, a.id, T0, { touch: false });
    expect(after.status === "valid" && after.session.role).toBe("barber");
    // The stale in-memory session object is re-checked against the database.
    expect((await createBarber(partner.session, "outro", T0)).error?.code).toBe("forbidden");
  });
});
