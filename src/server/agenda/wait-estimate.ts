/**
 * Calculated wait of the unified queue (pure; guide Fase 2, 2.4 and §7:
 * "espera = restante do atual + itens à frente"). Bookings and walk-ins of
 * one barber are items of the same queue, ordered by position.
 *
 * Example of the guide: 10 min left on the current service and items of 30
 * and 20 min ahead → 60 min.
 */
export type QueueItemState = "waiting" | "in_service";
export type WaitItem = { id: string; state: QueueItemState; durationMinutes: number; startedAt: Date | null; position: number };

/** Whole minutes left on a service in progress; an overrun counts as 0, never negative. */
export function remainingMinutes(item: Pick<WaitItem, "durationMinutes" | "startedAt">, now: Date): number {
  if (!item.startedAt) return item.durationMinutes;
  const end = item.startedAt.getTime() + item.durationMinutes * 60_000;
  return Math.max(0, Math.ceil((end - now.getTime()) / 60_000));
}

const byPosition = (a: WaitItem, b: WaitItem) => a.position - b.position || a.id.localeCompare(b.id);

/**
 * Wait until a NEW arrival would start with this barber: what is left on the
 * services in progress plus every waiting item.
 */
export function waitForNewArrival(items: readonly WaitItem[], now: Date): number {
  return items.reduce((total, item) => total + (item.state === "in_service" ? remainingMinutes(item, now) : item.durationMinutes), 0);
}

/** Wait of one waiting item: services in progress + waiting items ahead of it. Null if it is not waiting. */
export function waitForItem(items: readonly WaitItem[], itemId: string, now: Date): number | null {
  const ordered = [...items].sort(byPosition);
  const target = ordered.find((item) => item.id === itemId);
  if (!target || target.state !== "waiting") return null;
  let total = 0;
  for (const item of ordered) {
    if (item.state === "in_service") total += remainingMinutes(item, now);
    else if (item.position < target.position || (item.position === target.position && item.id < target.id)) total += item.durationMinutes;
  }
  return total;
}

/**
 * Shop-wide estimate shown publicly when the queue is calculated: the
 * shortest wait among barbers who are working now (a customer goes to the
 * first free chair). Null when nobody is working.
 */
export function shortestWait(perBarber: readonly (readonly WaitItem[])[], now: Date): number | null {
  if (perBarber.length === 0) return null;
  return Math.min(...perBarber.map((items) => waitForNewArrival(items, now)));
}

/** One barber as the public thermometer sees it: whether they work now and their open queue. */
export type BarberNow = { working: boolean; items: readonly WaitItem[] };

/**
 * Wait shown by the public thermometer when the shop uses the agenda (Jp,
 * 14/12: "espera calculada pela fila"): the shortest wait among the barbers
 * working now. Null when nobody works now (the manual report then decides).
 */
export function publicWaitEstimate(barbers: readonly BarberNow[], now: Date): number | null {
  return shortestWait(
    barbers.filter((b) => b.working).map((b) => b.items),
    now,
  );
}
