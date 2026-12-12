/**
 * Booking states and the only transitions allowed (pure; guide §2.5
 * `state-machine`). The database also refuses two bookings of one barber
 * occupying the same time while in an `OCCUPYING` state (exclusion constraint).
 *
 * - pending_payment: Pix deposit requested, slot held until the hold ends;
 * - booked: confirmed (no deposit required, or deposit paid);
 * - arrived: customer checked in (barber "cheguei" or the customer's own);
 * - in_service / completed: service started / finished by the barber;
 * - cancelled: by the customer, the shop or the policy;
 * - no_show: no check-in by T+10 (Fase 3 policy) or marked by the barber;
 * - expired: deposit not paid in time; the slot is free again. A LATE payment
 *   may revive it (→ booked) only if the slot is still free (exclusion constraint).
 */
export const BOOKING_STATES = ["pending_payment", "booked", "arrived", "in_service", "completed", "cancelled", "no_show", "expired"] as const;
export type BookingState = (typeof BOOKING_STATES)[number];

/** States that hold the slot in the agenda. */
export const OCCUPYING: readonly BookingState[] = ["pending_payment", "booked", "arrived", "in_service"];
/** States counted for "até 2 reservas ativas por telefone" (guide 2.3). */
export const ACTIVE_FOR_PHONE_LIMIT: readonly BookingState[] = ["pending_payment", "booked", "arrived"];

const TRANSITIONS: Record<BookingState, readonly BookingState[]> = {
  pending_payment: ["booked", "expired", "cancelled"],
  booked: ["arrived", "in_service", "cancelled", "no_show"],
  arrived: ["in_service", "booked", "cancelled", "no_show"],
  in_service: ["completed"],
  completed: [],
  cancelled: [],
  no_show: [],
  expired: ["booked"],
};

export function isBookingState(value: unknown): value is BookingState {
  return typeof value === "string" && (BOOKING_STATES as readonly string[]).includes(value);
}

export function canTransition(from: BookingState, to: BookingState): boolean {
  return TRANSITIONS[from].includes(to);
}

export const isFinal = (state: BookingState) => TRANSITIONS[state].length === 0;

/** Label shown to the shop and to the customer (pt-BR). "Multa" never appears (guide §7). */
export const BOOKING_STATE_LABEL: Record<BookingState, string> = {
  pending_payment: "Aguardando pagamento do sinal",
  booked: "Reservado",
  arrived: "Chegou",
  in_service: "Em atendimento",
  completed: "Concluído",
  cancelled: "Cancelado",
  no_show: "Não compareceu",
  expired: "Expirado (sinal não pago)",
};

/**
 * Check-in (Fase 2/3): the customer's own check-in counts from T−15; the
 * barber may mark arrival at any time the booking is active, and may revert
 * it only with a reason (audited by the caller).
 */
export const CUSTOMER_CHECK_IN_OPENS_MINUTES = 15;

export function canCustomerCheckIn(state: BookingState, startsAt: Date, now: Date): boolean {
  return state === "booked" && now.getTime() >= startsAt.getTime() - CUSTOMER_CHECK_IN_OPENS_MINUTES * 60_000;
}
