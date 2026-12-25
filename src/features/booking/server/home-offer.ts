import "server-only";

import { bookableDates, loadBookingContext, loadSlots, type BookingContext } from "@/server/booking/offer";
import { slotWords } from "@/server/queue/sign-schedule";
import type { ShopId } from "@/server/db/shop-id";
import { formatLocalTime, localDateOf } from "@/server/agenda/time";
import { publicRead } from "@/server/protection/public-reads";

import { bookingHref } from "../contracts";

/** One line of the price table (Figma "preco"): name, price in reais without "R$", detail. */
export type PriceRow = { serviceId: string; name: string; price: string; detail: string; href: string };
/** The sign's "próximo horário livre": words for the sign and the time for the button. */
export type NextSlot = { words: string; time: string; day: "hoje" | "outro"; href: string };
export type HomeOffer = { prices: PriceRow[]; next: NextSlot | null };

const DAYS_TO_SEARCH = 7;

/** "40", "42,50": the price as written on the wall, the table says "em R$". */
export function wallPrice(cents: number): string {
  const reais = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(reais) : `${reais},${String(rest).padStart(2, "0")}`;
}

/** "40 min", "1h10", "1h". */
export function shortDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`;
}

/**
 * One row per service, as in the Figma price table: the lowest price; the
 * detail is the duration and either "a partir de" (barbers charge different
 * prices) or who does it ("Bruno", "Rafael ou Bruno").
 */
export function priceRows(context: BookingContext): PriceRow[] {
  const byService = new Map<string, { name: string; offers: { barber: string; cents: number; minutes: number }[] }>();
  for (const barber of context.offers) {
    for (const s of barber.services) {
      const entry = byService.get(s.serviceId) ?? { name: s.name, offers: [] };
      entry.offers.push({ barber: barber.barberName, cents: s.priceCents, minutes: s.durationMinutes });
      byService.set(s.serviceId, entry);
    }
  }
  const order = context.serviceOrder ?? [];
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  const entries = [...byService.entries()].sort(([a], [b]) => rank(a) - rank(b));
  return entries.map(([serviceId, { name, offers }]) => {
    const cheapest = offers.reduce((a, b) => (b.cents < a.cents ? b : a));
    const differ = new Set(offers.map((o) => o.cents)).size > 1;
    const who = differ ? "a partir de" : offers.map((o) => o.barber).join(" ou ").replace(/ ou (?=.* ou )/g, ", ");
    return { serviceId, name, price: wallPrice(cheapest.cents), detail: `${shortDuration(cheapest.minutes)} · ${who}`, href: bookingHref({ servico: serviceId }) };
  });
}

/** Earliest free start of any barber, for each one's shortest service, looking up to a week ahead. */
async function nextFreeSlot(shopId: ShopId, context: BookingContext, now: Date): Promise<NextSlot | null> {
  for (const date of bookableDates(context.config, now).slice(0, DAYS_TO_SEARCH)) {
    const found = await Promise.all(
      context.offers.map(async (barber) => {
        const shortest = barber.services.reduce((a, b) => (b.durationMinutes < a.durationMinutes ? b : a));
        return (await loadSlots(shopId, context, barber.barberId, shortest.serviceId, date, now))?.[0] ?? null;
      }),
    );
    const first = found.filter((d): d is Date => d !== null).sort((a, b) => a.getTime() - b.getTime())[0];
    if (first) {
      const today = localDateOf(first) === localDateOf(now);
      return { words: slotWords(first, now), time: formatLocalTime(first), day: today ? "hoje" : "outro", href: bookingHref({ data: date }) };
    }
  }
  return null;
}

/**
 * Price table and next free start for the home page. A busy or failing read
 * gives an empty offer (no table, no button), never an error page.
 */
export async function loadHomeOffer(shopId: ShopId, now: Date): Promise<HomeOffer> {
  try {
    return await publicRead(shopId, async () => {
      const context = await loadBookingContext(shopId, false);
      if (!context || context.offers.length === 0) return { prices: [], next: null };
      return { prices: priceRows(context), next: await nextFreeSlot(shopId, context, now) };
    });
  } catch {
    return { prices: [], next: null };
  }
}
