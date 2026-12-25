import { addDays, formatLocalTime, localDateOf, type LocalDate } from "@/server/agenda/time";

import { isOpenAt, nextScheduleChange, SHOP_TIME_ZONE, type WeeklyHours } from "./opening-hours";

/**
 * What the live sign says about the opening hours (pure, receives `now`):
 * open → when it closes; closed → when it opens again. Words follow the Figma
 * "letreiro" ("fecha às 20:00", "volta amanhã", "abre amanhã", "09:00").
 */
export type SignSchedule = { open: true; closesAt: string | null } | { open: false; opensAt: { day: string; time: string } | null };

const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { timeZone: SHOP_TIME_ZONE, weekday: "long" });
const WEEKDAY_SHORT = new Intl.DateTimeFormat("pt-BR", { timeZone: SHOP_TIME_ZONE, weekday: "short" });

/** "hoje", "amanhã" or the weekday ("segunda"), relative to `now` in the shop's zone. */
export function dayWord(at: Date, now: Date, short = false): string {
  const today = localDateOf(now, SHOP_TIME_ZONE);
  const day: LocalDate = localDateOf(at, SHOP_TIME_ZONE);
  if (day === today) return "hoje";
  if (day === addDays(today, 1)) return "amanhã";
  return (short ? WEEKDAY_SHORT : WEEKDAY).format(at).replace("-feira", "");
}

/** "hoje, 15:20", "amanhã, 09:00", "sáb., 09:00". */
export function slotWords(at: Date, now: Date): string {
  return `${dayWord(at, now, true)}, ${formatLocalTime(at, SHOP_TIME_ZONE)}`;
}

export function signSchedule(hours: WeeklyHours, now: Date): SignSchedule {
  const change = nextScheduleChange(hours, now);
  if (isOpenAt(hours, now)) return { open: true, closesAt: change ? formatLocalTime(change, SHOP_TIME_ZONE) : null };
  return { open: false, opensAt: change ? { day: dayWord(change, now), time: formatLocalTime(change, SHOP_TIME_ZONE) } : null };
}
