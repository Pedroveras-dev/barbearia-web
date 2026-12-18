import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { createBooking } from "@/server/booking/create";
import { finishItem, forgive, markArrived, markNoShow, registerWalkIn, revertArrival, setOwnTolerance, startItem } from "@/server/booking/staff-ops";

import { agendaShop, bookingInput, later, NOW } from "./booking-fixtures";

// A role like the production application role: no superuser, no BYPASSRLS.
// The test database user creates it once; every check runs under SET LOCAL ROLE.
const APP_ROLE = "barbearia_app_rls_test";

beforeAll(async () => {
  await getDb().execute(sql.raw(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
      CREATE ROLE ${APP_ROLE} NOLOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
  END $$`));
  await getDb().execute(sql.raw(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE}`));
});

/** Runs `query` as the application role, with app.shop_id set to `shopId` (or unset). */
async function asAppRole<T extends Record<string, unknown>>(shopId: string | null, query: string): Promise<T[]> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql.raw(`SET LOCAL ROLE ${APP_ROLE}`));
    if (shopId) await tx.execute(sql`select set_config('app.shop_id', ${shopId}, true)`);
    return (await tx.execute(sql.raw(query))).rows as T[];
  });
}

describe("row level security (guide 2.4 item 8)", () => {
  it("the application role sees only the shop of app.shop_id, and nothing without it", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    expect((await createBooking(a.id, bookingInput(a, "10:00"), NOW, false)).ok).toBe(true);
    expect((await createBooking(b.id, bookingInput(b, "10:00"), NOW, false)).ok).toBe(true);
    for (const table of ["bookings", "customers", "services", "barber_profiles", "barber_services", "agenda_settings"]) {
      expect(await asAppRole(null, `select shop_id from ${table}`), `${table} sem app.shop_id`).toEqual([]);
      const rowsA = await asAppRole<{ shop_id: string }>(a.id, `select shop_id from ${table}`);
      expect(rowsA.length, table).toBeGreaterThan(0);
      expect(rowsA.every((r) => r.shop_id === a.id), table).toBe(true);
    }
  });

  it("the application role cannot write a row of another shop", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const refused = await asAppRole(a.id, `insert into services (shop_id, name) values ('${b.id}', 'Invasão')`).then(
      () => "gravou",
      (error: unknown) => (error instanceof Error && error.cause instanceof Error ? error.cause.message : String(error)),
    );
    expect(refused).toMatch(/row-level security/);
    const updated = await asAppRole<{ id: string }>(a.id, `update services set name = 'Trocado' where shop_id = '${b.id}' returning id`);
    expect(updated).toEqual([]);
  });

  it("the table owner is subject to the policies too (FORCE), unlike a BYPASSRLS superuser", async () => {
    const forced = await getDb().execute<{ relname: string; relforcerowsecurity: boolean }>(
      sql`select relname, relforcerowsecurity from pg_class where relname in ('bookings', 'customers', 'queue_items', 'services', 'barber_profiles', 'barber_services', 'barber_time_off', 'agenda_settings')`,
    );
    expect(forced.rows).toHaveLength(8);
    expect(forced.rows.every((r) => r.relforcerowsecurity)).toBe(true);
  });
});

describe("barber panel operations (guide 2.4/2.5)", () => {
  it("cheguei → iniciar → finalizar moves the booking through the unified queue", async () => {
    const a = await agendaShop("a");
    const booked = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    if (!booked.ok) throw new Error(booked.error);
    const id = booked.data.booking.id;
    expect((await markArrived(a.barber, id, later(100))).ok).toBe(true);
    const [queued] = await tenantDb(a.id).booking.openQueue(a.barber.userId);
    expect(queued?.item).toMatchObject({ source: "booking", bookingId: id, durationMinutes: 30, state: "waiting" });
    expect((await startItem(a.barber, queued!.item.id, later(105))).ok).toBe(true);
    expect((await tenantDb(a.id).booking.findById(id))?.state).toBe("in_service");
    expect((await finishItem(a.barber, queued!.item.id, later(130))).ok).toBe(true);
    expect((await tenantDb(a.id).booking.findById(id))?.state).toBe("completed");
    expect(await tenantDb(a.id).booking.openQueue()).toEqual([]);
  });

  it("one customer in the chair per barber; a stale second click changes nothing", async () => {
    const a = await agendaShop("a");
    const first = await registerWalkIn(a.barber, { durationMinutes: 20 }, NOW);
    const second = await registerWalkIn(a.barber, { durationMinutes: 30 }, NOW);
    if (!first.ok || !second.ok) throw new Error("walk-in");
    const [s1, s2] = await Promise.all([startItem(a.barber, first.data.id, NOW), startItem(a.barber, second.data.id, NOW)]);
    expect([s1.ok, s2.ok].filter(Boolean)).toHaveLength(1);
    expect((await finishItem(a.barber, second.data.id, later(1))).ok).toBe(s2.ok);
  });

  it("a barber cannot operate another barber's booking; the owner can", async () => {
    const a = await agendaShop("a");
    const booked = await createBooking(a.id, { ...bookingInput(a, "10:00"), barberId: a.owner.userId }, NOW, false);
    if (!booked.ok) throw new Error(booked.error);
    expect(await markArrived(a.barber, booked.data.booking.id, later(100))).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await markArrived(a.owner, booked.data.booking.id, later(100))).ok).toBe(true);
  });

  it("staff of B cannot touch a booking of A (tampered id)", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const booked = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    if (!booked.ok) throw new Error(booked.error);
    expect(await markArrived(b.owner, booked.data.booking.id, later(100))).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await tenantDb(a.id).booking.findById(booked.data.booking.id))?.state).toBe("booked");
  });

  it("reverting a check-in needs a reason; 'Cliente ausente' only after the 5 min tolerance and reinforces the next deposit", async () => {
    const a = await agendaShop("a");
    const booked = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    if (!booked.ok) throw new Error(booked.error);
    const id = booked.data.booking.id;
    expect((await markArrived(a.barber, id, later(110))).ok).toBe(true);
    expect(await revertArrival(a.barber, id, "", later(111))).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect((await revertArrival(a.barber, id, "marcado por engano", later(111))).ok).toBe(true);
    // 10:00 local is NOW + 120 min; the default tolerance is 5 min (Jp, 17/12/2026).
    expect(await markNoShow(a.barber, id, later(124))).toMatchObject({ ok: false, error: { code: "too_early" } });
    expect((await markNoShow(a.barber, id, later(125))).ok).toBe(true);
    const customer = await getDb().execute<{ reinforced_deposit: boolean }>(sql`select reinforced_deposit from customers where shop_id = ${a.id}`);
    expect(customer.rows[0]?.reinforced_deposit).toBe(true);
    const audit = await getDb().execute<{ action: string; reason: string | null }>(sql`select action, reason from audit_events where shop_id = ${a.id} order by created_at`);
    expect(audit.rows.map((r) => r.action)).toEqual(["booking.created", "booking.arrived", "booking.arrival_reverted", "booking.no_show"]);
    expect(audit.rows[2]?.reason).toBe("marcado por engano");
  });

  it("each barber's own tolerance decides 'Cliente ausente', audited, and never touches another shop", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    expect(await setOwnTolerance(a.barber, 61, NOW)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await setOwnTolerance(a.barber, -1, NOW)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect((await setOwnTolerance(a.barber, 15, NOW)).ok).toBe(true);
    expect(await tenantDb(a.id).agenda.toleranceOf(a.barber.userId)).toBe(15);
    expect(await tenantDb(b.id).agenda.toleranceOf(b.barber.userId)).toBe(5);
    // Shop B cannot read nor write A's barber through its own scope.
    expect(await tenantDb(b.id).agenda.setTolerance(a.barber.userId, 0)).toBe(false);
    expect(await tenantDb(a.id).agenda.toleranceOf(a.barber.userId)).toBe(15);

    const booked = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    if (!booked.ok) throw new Error(booked.error);
    expect(await markNoShow(a.barber, booked.data.booking.id, later(134))).toMatchObject({ ok: false, error: { code: "too_early" } });
    expect((await markNoShow(a.barber, booked.data.booking.id, later(135))).ok).toBe(true);
    const audit = await getDb().execute<{ action: string; actor_user_id: string }>(sql`select action, actor_user_id from audit_events where shop_id = ${a.id} and action = 'agenda.tolerance_updated'`);
    expect(audit.rows).toEqual([{ action: "agenda.tolerance_updated", actor_user_id: a.barber.userId }]);
  });

  it("'Contar atendimento' keeps no name nor phone; 'Identificar cliente' keeps them with the notice version (no checkbox)", async () => {
    const a = await agendaShop("a");
    expect((await registerWalkIn(a.barber, { durationMinutes: 30 }, NOW)).ok).toBe(true);
    expect((await getDb().execute(sql`select 1 from customers where shop_id = ${a.id}`)).rows).toHaveLength(0);
    expect(await registerWalkIn(a.barber, { durationMinutes: 30, customer: { name: "Fulano", phone: "123", consent: true } }, NOW)).toMatchObject({ ok: false });
    expect((await registerWalkIn(a.barber, { durationMinutes: 30, customer: { name: "Fulano", phone: "85988887777", consent: true } }, NOW)).ok).toBe(true);
    const rows = await getDb().execute<{ consent_at: Date | null }>(sql`select consent_at from customers where shop_id = ${a.id}`);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.consent_at).not.toBeNull();
  });
});

describe("owner without a barber profile (Jp, 17/12)", () => {
  it("'Contar atendimento' creates a non-bookable profile instead of refusing, and never changes an existing one", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    await getDb().execute(sql`delete from barber_profiles where user_id = ${a.owner.userId}`);
    expect((await registerWalkIn(a.owner, { durationMinutes: 20 }, NOW)).ok).toBe(true);
    const profile = await getDb().execute<{ bookable: boolean; shop_id: string }>(sql`select bookable, shop_id from barber_profiles where user_id = ${a.owner.userId}`);
    expect(profile.rows).toEqual([{ bookable: false, shop_id: a.id }]);

    expect((await registerWalkIn(a.barber, { durationMinutes: 20 }, NOW)).ok).toBe(true);
    const kept = await getDb().execute<{ display_name: string; bookable: boolean }>(sql`select display_name, bookable from barber_profiles where user_id = ${a.barber.userId}`);
    expect(kept.rows).toEqual([{ display_name: "Barbeiro a", bookable: true }]);

    // Another shop's person never gets a profile through B.
    const c = await agendaShop("c");
    await getDb().execute(sql`delete from barber_profiles where user_id = ${c.owner.userId}`);
    expect(await tenantDb(b.id).agenda.ensureBarber(c.owner.userId, "intruso")).toBe(false);
    expect((await getDb().execute(sql`select 1 from barber_profiles where user_id = ${c.owner.userId}`)).rows).toHaveLength(0);
  });
});

describe("personal data retention (guide 2.8)", () => {
  it("anonymizes customers inactive for 12 months, never one with an occupying booking, only in this shop", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    expect((await createBooking(a.id, bookingInput(a, "10:00", "85911112222"), NOW, false)).ok).toBe(true);
    expect((await createBooking(b.id, bookingInput(b, "10:00", "85933334444"), NOW, false)).ok).toBe(true);
    await getDb().execute(sql`update customers set last_activity_at = ${later(-60 * 24 * 400)}`);
    expect(await tenantDb(a.id).booking.anonymizeInactive(later(-60 * 24 * 365), NOW)).toBe(0); // booking still occupies
    await getDb().execute(sql`update bookings set state = 'completed', finished_at = ${NOW} where shop_id = ${a.id}`);
    expect(await tenantDb(a.id).booking.anonymizeInactive(later(-60 * 24 * 365), NOW)).toBe(1);
    const rows = await getDb().execute<{ shop_id: string; phone: string | null }>(sql`select shop_id, phone from customers order by shop_id = ${a.id} desc`);
    expect(rows.rows.find((r) => r.shop_id === a.id)?.phone).toBeNull();
    expect(rows.rows.find((r) => r.shop_id === b.id)?.phone).toBe("5585933334444");
  });
});

describe("forgiveness (guide 3.9)", () => {
  it("after a no-show the barber forgives: reinforced deposit removed, audited, never harsher", async () => {
    const a = await agendaShop("perdao");
    const created = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false);
    if (!created.ok) throw new Error(created.error);
    const id = created.data.booking.id;
    const tooSoon = await forgive(a.barber, id, "cliente avisou", later(200));
    expect(tooSoon.ok).toBe(false); // still booked: nothing to forgive
    expect((await markNoShow(a.barber, id, later(200))).ok).toBe(true);
    expect((await forgive(a.barber, id, "x", later(201))).ok).toBe(false); // reason required
    expect((await forgive(a.barber, id, "cliente avisou do pneu furado", later(201))).ok).toBe(true);
    const customer = await getDb().execute<{ reinforced: boolean }>(sql`select reinforced_deposit as reinforced from customers where shop_id = ${a.id}`);
    expect(customer.rows[0]?.reinforced).toBe(false);
    const audits = await getDb().execute<{ n: number }>(sql`select count(*)::int as n from audit_events where shop_id = ${a.id} and action = 'booking.forgiven'`);
    expect(audits.rows[0]?.n).toBe(1);
  });
});
