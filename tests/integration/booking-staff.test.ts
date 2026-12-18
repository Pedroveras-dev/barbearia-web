import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { loadBookingPage } from "@/features/booking/server/public";
import { createBooking } from "@/server/booking/create";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";

import { agendaShop, at, bookingInput, DATE, NOW } from "./booking-fixtures";

const hostShop = (shop: { id: Awaited<ReturnType<typeof agendaShop>>["id"] }, slug: string) => ({ id: shop.id, slug, name: `Barbearia ${slug}`, host: `${slug}.barbearia.test` });

describe("booking made by the shop for a customer (Jp, 17/12)", () => {
  it("no deposit even with Pix ready, audited as the staff member, staff notice version", async () => {
    const a = await agendaShop("a", { deposit: true });
    const result = await createBooking(a.id, bookingInput(a, "10:00"), NOW, true, { userId: a.owner.userId });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.booking).toMatchObject({ state: "booked", depositCents: null, holdExpiresAt: null, priceCents: 3500 });
    const audit = await getDb().execute<{ actor_type: string; actor_user_id: string | null }>(
      sql`select actor_type, actor_user_id from audit_events where shop_id = ${a.id} and action = 'booking.created'`,
    );
    expect(audit.rows).toEqual([{ actor_type: "user", actor_user_id: a.owner.userId }]);
    const customer = await getDb().execute<{ consent_version: string }>(sql`select consent_version from customers where shop_id = ${a.id}`);
    expect(customer.rows[0]?.consent_version).toBe("aviso-reserva-equipe-v1");
    expect(await tenantDb(a.id).booking.customerPhone(result.data.booking.customerId)).toBe("5585988887777");
  });

  it("the staff may book with only the name and time (no phone), with a note; never merged with another nameless customer", async () => {
    const a = await agendaShop("a");
    const first = await createBooking(a.id, { ...bookingInput(a, "10:00"), name: "João", phone: null, note: "  barba   também " }, NOW, false, { userId: a.owner.userId });
    const second = await createBooking(a.id, { ...bookingInput(a, "11:00"), name: "João", phone: "" }, NOW, false, { userId: a.owner.userId });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.data.booking.note).toBe("barba também");
    expect(second.data.booking.note).toBeNull();
    expect(first.data.booking.customerId).not.toBe(second.data.booking.customerId);
    expect(await tenantDb(a.id).booking.customerPhone(first.data.booking.customerId)).toBeNull();
    const rows = await getDb().execute<{ phone: string | null; consent_version: string }>(sql`select phone, consent_version from customers where shop_id = ${a.id}`);
    expect(rows.rows).toEqual([
      { phone: null, consent_version: "aviso-reserva-equipe-v1" },
      { phone: null, consent_version: "aviso-reserva-equipe-v1" },
    ]);
    // A phone given by the staff must still be a valid one.
    expect(await createBooking(a.id, { ...bookingInput(a, "12:00"), phone: "123" }, NOW, false, { userId: a.owner.userId })).toEqual({ ok: false, error: "invalid_input" });
  });

  it("the public booking with Pix ready still asks the deposit (staff option is not the default)", async () => {
    const a = await agendaShop("a", { deposit: true });
    const result = await createBooking(a.id, bookingInput(a, "10:00"), NOW, true);
    expect(result.ok && result.data.booking.state).toBe("pending_payment");
  });

  it("the staff may book a start sooner than the public lead time, never in the past", async () => {
    const a = await agendaShop("a");
    expect(await createBooking(a.id, bookingInput(a, "08:30"), NOW, false)).toEqual({ ok: false, error: "slot_taken" });
    expect((await createBooking(a.id, bookingInput(a, "08:30"), NOW, false, { userId: a.owner.userId })).ok).toBe(true);
    expect(await createBooking(a.id, bookingInput(a, "07:30"), NOW, false, { userId: a.owner.userId })).toEqual({ ok: false, error: "slot_taken" });
  });

  it("A and B: a barber of A cannot be booked in B, and phones stay in their own shop", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    const crossed = { ...bookingInput(a, "10:00"), serviceId: b.serviceId };
    expect((await createBooking(b.id, crossed, NOW, false, { userId: b.owner.userId })).ok).toBe(false);
    const inA = await createBooking(a.id, bookingInput(a, "10:00"), NOW, false, { userId: a.owner.userId });
    expect(inA.ok).toBe(true);
    if (!inA.ok) return;
    expect(await tenantDb(b.id).booking.customerPhone(inA.data.booking.customerId)).toBeNull();
    expect(await tenantDb(b.id).booking.customerPhone("not-a-uuid")).toBeNull();
    const inB = await createBooking(b.id, bookingInput(b, "10:00"), NOW, false, { userId: b.owner.userId });
    expect(inB.ok).toBe(true);
  });

  it("panel page: the barber sees only their own agenda; the owner sees everyone; staff slots ignore the lead", async () => {
    const a = await agendaShop("a");
    const shop = hostShop(a, "a");
    const asBarber = await loadBookingPage(shop, { barbeiro: null, servico: null, data: null }, NOW, { userId: a.barber.userId, role: "barber" });
    expect(asBarber.status === "choose" && asBarber.barbers.map((b) => b.barberId)).toEqual([a.barber.userId]);
    const asOwner = await loadBookingPage(shop, { barbeiro: null, servico: null, data: null }, NOW, { userId: a.owner.userId, role: "owner" });
    expect(asOwner.status === "choose" && asOwner.barbers).toHaveLength(2);
    const day = await loadBookingPage(shop, { barbeiro: a.barber.userId, servico: a.serviceId, data: DATE }, NOW, { userId: a.owner.userId, role: "owner" });
    expect(day.status === "choose" && day.selected?.slots.map((s) => s.value)).toContain(at("08:30"));
  });
});
