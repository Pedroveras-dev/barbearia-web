import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { withStaffLock } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import { findCustomerSession, issueResetCode, loginCustomer, logoutCustomer, registerCustomer, resetCustomerPassword } from "@/server/customer-auth/accounts";
import { createBooking } from "@/server/booking/create";
import { cancelOwnBooking, findAccountBooking } from "@/server/booking/customer";
import { tenantDb } from "@/server/db/tenant";

import { agendaShop, bookingInput, later, NOW } from "./booking-fixtures";

const PHONE = "(85) 98888-7777";
const PASSWORD = "corte-de-sabado";

describe("customer accounts (Jp, 17/12/2026: phone and password)", () => {
  it("registers, signs in and finds the session only on its own shop", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const created = await registerCustomer(a.id, { name: "Ana Cliente", phone: PHONE, password: PASSWORD }, NOW);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const session = await findCustomerSession(a.id, created.data.token, NOW);
    expect(session).toMatchObject({ name: "Ana Cliente", phone: "5585988887777" });
    // The token of shop A is nothing on shop B (row level security), and the phone has no account there.
    expect(await findCustomerSession(b.id, created.data.token, NOW)).toBeNull();
    expect((await loginCustomer(b.id, { phone: PHONE, password: PASSWORD }, NOW)).ok).toBe(false);
    const login = await loginCustomer(a.id, { phone: "85988887777", password: PASSWORD }, NOW);
    expect(login.ok).toBe(true);
  });

  it("the account reuses the customer of earlier bookings without renaming it", async () => {
    const a = await agendaShop("a");
    const booked = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    expect(booked.ok).toBe(true);
    const created = await registerCustomer(a.id, { name: "Outro Nome", phone: "85988887777", password: PASSWORD }, NOW);
    if (!created.ok || !booked.ok) throw new Error("setup");
    const session = await findCustomerSession(a.id, created.data.token, NOW);
    expect(session?.customerId).toBe(booked.data.booking.customerId);
    expect(session?.name).toBe("Cliente Teste"); // the staff's records keep the name they knew
  });

  it("one account per phone per shop; weak passwords and the phone itself are refused", async () => {
    const a = await agendaShop("a");
    expect(await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: "12345678" }, NOW)).toMatchObject({ ok: false, error: { code: "weak_password" } });
    expect(await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: "x88887777x" }, NOW)).toMatchObject({ ok: false, error: { code: "weak_password" } });
    expect((await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: PASSWORD }, NOW)).ok).toBe(true);
    expect(await registerCustomer(a.id, { name: "Outra", phone: PHONE, password: "outra-senha-boa" }, NOW)).toMatchObject({ ok: false, error: { code: "phone_taken" } });
  });

  it("wrong passwords lock the phone, with the same message for an unknown phone", async () => {
    const a = await agendaShop("a");
    await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: PASSWORD }, NOW);
    const unknown = await loginCustomer(a.id, { phone: "85911112222", password: PASSWORD }, NOW);
    const wrong = await loginCustomer(a.id, { phone: PHONE, password: "senha-errada-x" }, NOW);
    expect(unknown).toEqual(wrong);
    for (let i = 0; i < 6; i++) await loginCustomer(a.id, { phone: PHONE, password: "senha-errada-x" }, NOW);
    expect(await loginCustomer(a.id, { phone: PHONE, password: PASSWORD }, NOW)).toMatchObject({ ok: false, error: { code: "locked" } });
  });

  it("logout and expiry end the session", async () => {
    const a = await agendaShop("a");
    const created = await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: PASSWORD }, NOW);
    if (!created.ok) throw new Error("setup");
    expect(await findCustomerSession(a.id, created.data.token, later(60 * 24 * 31))).toBeNull();
    await logoutCustomer(a.id, created.data.token, NOW);
    expect(await findCustomerSession(a.id, created.data.token, NOW)).toBeNull();
  });

  it("only the owner issues a reset code; it works once, on its own shop, and ends the other sessions", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const created = await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: PASSWORD }, NOW);
    if (!created.ok) throw new Error("setup");
    const byBarber = await withStaffLock(a.barber, "staff.manage", (tx) => issueResetCode(tx, a.id, PHONE, NOW, a.barber.userId));
    expect(byBarber.ok).toBe(false);
    // The owner of B cannot reach A's customer.
    const fromB = await withStaffLock(b.owner, "staff.manage", (tx) => issueResetCode(tx, b.id, PHONE, NOW, b.owner.userId));
    expect(fromB).toEqual({ ok: true, data: null });
    const issued = await withStaffLock(a.owner, "staff.manage", (tx) => issueResetCode(tx, a.id, PHONE, NOW, a.owner.userId));
    if (!issued.ok || !issued.data) throw new Error("no code");
    const code = issued.data.code;
    expect(code).toMatch(/^\d{8}$/);
    expect((await resetCustomerPassword(b.id, { phone: PHONE, code, password: "nova-senha-boa" }, NOW)).ok).toBe(false);
    const reset = await resetCustomerPassword(a.id, { phone: PHONE, code, password: "nova-senha-boa" }, later(5));
    expect(reset.ok).toBe(true);
    expect(await findCustomerSession(a.id, created.data.token, later(5))).toBeNull();
    expect((await resetCustomerPassword(a.id, { phone: PHONE, code, password: "outra-senha-boa" }, later(6))).ok).toBe(false);
    expect((await loginCustomer(a.id, { phone: PHONE, password: "nova-senha-boa" }, later(7))).ok).toBe(true);
    const audit = await getDb().execute(sql`select action from audit_events where shop_id = ${a.id} and action like 'customer.%' order by created_at, action`);
    expect(audit.rows.map((r) => r.action)).toEqual(["customer.account_created", "customer.password_reset_issued", "customer.password_reset"]);
  });

  it("a reset code stops after 5 wrong tries and after 15 minutes", async () => {
    const a = await agendaShop("a");
    await registerCustomer(a.id, { name: "Ana", phone: PHONE, password: PASSWORD }, NOW);
    const issued = await withStaffLock(a.owner, "staff.manage", (tx) => issueResetCode(tx, a.id, PHONE, NOW, a.owner.userId));
    if (!issued.ok || !issued.data) throw new Error("no code");
    const wrong = issued.data.code === "00000000" ? "11111111" : "00000000";
    for (let i = 0; i < 5; i++) await resetCustomerPassword(a.id, { phone: PHONE, code: wrong, password: "nova-senha-boa" }, NOW);
    expect((await resetCustomerPassword(a.id, { phone: PHONE, code: issued.data.code, password: "nova-senha-boa" }, NOW)).ok).toBe(false);
    const again = await withStaffLock(a.owner, "staff.manage", (tx) => issueResetCode(tx, a.id, PHONE, NOW, a.owner.userId));
    if (!again.ok || !again.data) throw new Error("no code");
    expect((await resetCustomerPassword(a.id, { phone: PHONE, code: again.data.code, password: "nova-senha-boa" }, later(16))).ok).toBe(false);
  });

  it("an account sees and cancels only the bookings it made itself (phones are not verified)", async () => {
    const a = await agendaShop("a", { maxActivePerPhone: 5 });
    // A booking of this phone made before the account (someone else may have registered the phone).
    const before = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    const ana = await registerCustomer(a.id, { name: "Cliente Teste", phone: "85988887777", password: PASSWORD }, later(1));
    const bia = await registerCustomer(a.id, { name: "Bia", phone: "85911112222", password: PASSWORD }, later(1));
    if (!before.ok || !ana.ok || !bia.ok) throw new Error("setup");
    const after = await createBooking(a.id, { ...bookingInput(a, "11:00"), byAccount: true }, later(2), false);
    // The staff books for the same phone after the account exists (security review of 17/12: account squatting).
    const byStaff = await createBooking(a.id, { ...bookingInput(a, "12:00"), byAccount: true }, later(2), false, { userId: a.owner.userId });
    if (!after.ok || !byStaff.ok) throw new Error("setup");
    expect(byStaff.data.booking.byAccount).toBe(false);
    const anaSession = (await findCustomerSession(a.id, ana.data.token, later(2)))!;
    const biaSession = (await findCustomerSession(a.id, bia.data.token, later(2)))!;

    const listed = await tenantDb(a.id).booking.listForCustomer(anaSession.customerId, anaSession.accountCreatedAt, NOW);
    expect(listed.map((b) => b.id)).toEqual([after.data.booking.id]);
    expect(await findAccountBooking(a.id, anaSession.customerId, anaSession.accountCreatedAt, before.data.booking.id)).toBeNull();
    expect(await findAccountBooking(a.id, anaSession.customerId, anaSession.accountCreatedAt, byStaff.data.booking.id)).toBeNull();
    expect(await findAccountBooking(a.id, biaSession.customerId, biaSession.accountCreatedAt, after.data.booking.id)).toBeNull();
    const own = await findAccountBooking(a.id, anaSession.customerId, anaSession.accountCreatedAt, after.data.booking.id);
    expect((await cancelOwnBooking(a.id, own, later(3), null)).ok).toBe(true);
  });
});
