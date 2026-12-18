import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { normalizeBrPhone } from "@/lib/br-phone";
import { addMinutes, localDateOf } from "@/server/agenda/time";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import type { Booking } from "@/server/db/schema-agenda";
import { depositFor } from "@/server/payments/policy";

import { appendBookingAudit } from "./audit";
import { loadBookingContext, loadSlots } from "./offer";
import { ACTIVE_FOR_PHONE_LIMIT } from "./state-machine";

/**
 * Version of the privacy notice shown next to the booking form (Jp, 17/12/2026:
 * no consent checkbox; name and phone are used to carry out the booking the
 * person asked for). Stored in consent_version/policy_snapshot as the notice
 * shown, not as a ticked box. Change it when the text changes.
 */
export const CONSENT_VERSION = "aviso-reserva-v1";
/** Notice for bookings made by the staff (phone, counter, DM); text in features/booking. */
export const STAFF_CONSENT_VERSION = "aviso-reserva-equipe-v1";

export type CreateBookingInput = {
  /** Made by a signed-in customer account (shown in its "Minhas reservas"). */
  byAccount?: boolean;
  barberId: string;
  serviceId: string;
  date: string;
  startsAt: string;
  name: string;
  /** Required on the public page; optional when the staff books (Jp, 17/12/2026: at least name and time). */
  phone: string | null;
  /** Optional note ("descrição opcional"), up to 300 characters; never public. */
  note?: string | null;
  /** Ignored: kept so older callers compile; there is no consent checkbox anymore. */
  consent?: boolean;
};
export type CreateBookingError = "not_available" | "invalid_input" | "slot_taken" | "limit_reached";
export type CreatedBooking = { booking: Booking; manageToken: string };
type Outcome = { ok: true; data: CreatedBooking } | { ok: false; error: CreateBookingError };

export const hashManageToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/**
 * Public booking (guide 2.3). The server re-derives everything from the
 * database: shop from the Host, barber/service/price from the shop's offer,
 * and the chosen start must still be one of the free starts NOW. In one
 * transaction under row level security: the customer row is locked (limit of
 * active bookings per phone counted without races), the booking is written
 * with the policy snapshot, and the database exclusion constraint turns a
 * concurrent booking of the same slot into `slot_taken` (HTTP 409).
 */
/**
 * Booked by the shop's staff for a customer (phone, counter, Instagram DM):
 * no deposit (payments come later, Jp 17/12), any free start from now on, and
 * the audit names the person. Who may do it is checked by the caller.
 */
export type StaffBooking = { userId: string };

export async function createBooking(shopId: ShopId, input: CreateBookingInput, now: Date, paymentsReady: boolean, staff?: StaffBooking): Promise<Outcome> {
  const rawPhone = input.phone?.trim() ?? "";
  const phone = rawPhone ? normalizeBrPhone(rawPhone) : null;
  const name = input.name.trim().replace(/\s+/g, " ");
  const note = input.note?.trim().replace(/\s+/g, " ") || null;
  const startsAt = new Date(input.startsAt);
  // A phone is required from the public page; the staff may leave it out, but never send a malformed one.
  if ((rawPhone && !phone) || (!phone && !staff) || name.length < 2 || name.length > 80 || (note !== null && note.length > 300)) {
    return { ok: false, error: "invalid_input" };
  }
  if (Number.isNaN(startsAt.getTime()) || localDateOf(startsAt) !== input.date) return { ok: false, error: "invalid_input" };

  const context = await loadBookingContext(shopId, paymentsReady);
  if (!context) return { ok: false, error: "not_available" };
  const offer = context.offers.find((o) => o.barberId === input.barberId)?.services.find((s) => s.serviceId === input.serviceId);
  if (!offer) return { ok: false, error: "not_available" };
  const slots = await loadSlots(shopId, context, input.barberId, input.serviceId, input.date, now, staff ? 0 : undefined);
  if (!slots?.some((s) => s.getTime() === startsAt.getTime())) return { ok: false, error: "slot_taken" };

  const manageToken = randomBytes(32).toString("base64url");
  const store = tenantDb(shopId).booking;
  return store.transaction(async (tx) => {
    const consentVersion = staff ? STAFF_CONSENT_VERSION : CONSENT_VERSION;
    const customer = phone
      ? await store.upsertCustomerForBooking(tx, { name, phone, consentVersion, at: now })
      : await store.insertNamedCustomer(tx, { name, consentVersion, at: now });
    if ((await store.activeCount(tx, customer.id, ACTIVE_FOR_PHONE_LIMIT, now)) >= context.config.maxActivePerPhone) {
      return { ok: false as const, error: "limit_reached" as const };
    }
    const deposit = context.deposit && !staff ? depositFor(offer.priceCents, context.deposit, customer.reinforcedDeposit) : null;
    const inserted = await store.insert(tx, {
      barberUserId: input.barberId,
      serviceId: input.serviceId,
      customerId: customer.id,
      startsAt,
      endsAt: addMinutes(startsAt, offer.durationMinutes),
      occupiedUntil: addMinutes(startsAt, offer.durationMinutes + offer.bufferMinutes),
      state: deposit !== null ? "pending_payment" : "booked",
      priceCents: offer.priceCents,
      depositCents: deposit,
      policySnapshot: { agenda: context.config, payment: context.deposit, reinforced: customer.reinforcedDeposit, consentVersion: staff ? STAFF_CONSENT_VERSION : CONSENT_VERSION },
      holdExpiresAt: deposit !== null && context.deposit ? addMinutes(now, context.deposit.pixHoldMinutes) : null,
      manageTokenHash: hashManageToken(manageToken),
      note,
      byAccount: input.byAccount === true && !staff,
      createdAt: now,
    });
    if (!inserted.ok) return { ok: false as const, error: "slot_taken" as const };
    await appendBookingAudit(tx, { shopId, actor: staff ? { type: "user", userId: staff.userId } : { type: "customer" }, action: "booking.created", targetRef: `reserva:${inserted.booking.id}`, at: now });
    return { ok: true as const, data: { booking: inserted.booking, manageToken } };
  });
}
