import { formatBrPhone } from "@/lib/br-phone";
import type { ShopContent } from "@/server/branding/content";
import type { Interval, Weekday, WeeklyHours } from "@/server/queue/opening-hours";

/**
 * Public info of a shop (pure): contact links and the weekly schedule in
 * pt-BR. Numbers are written by the platform team (shop:branding, T11) and are
 * re-checked here; a malformed value is dropped, never turned into a link.
 */
export type ContactLink = { kind: "whatsapp" | "phone"; label: string; display: string; href: string };
export type DayHours = { day: Weekday; label: string; text: string };

export function contactLinks(content: Pick<ShopContent, "whatsapp" | "phone">): ContactLink[] {
  const links: ContactLink[] = [];
  const whatsapp = content.whatsapp ? formatBrPhone(content.whatsapp) : null;
  if (content.whatsapp && whatsapp) links.push({ kind: "whatsapp", label: "WhatsApp", display: whatsapp, href: `https://wa.me/${content.whatsapp}` });
  const phone = content.phone ? formatBrPhone(content.phone) : null;
  if (content.phone && phone) links.push({ kind: "phone", label: "Telefone", display: phone, href: `tel:+${content.phone}` });
  return links;
}

// Monday first, as Brazilian shops usually list their hours.
const DAYS: readonly (readonly [Weekday, string])[] = [
  ["mon", "Segunda-feira"],
  ["tue", "Terça-feira"],
  ["wed", "Quarta-feira"],
  ["thu", "Quinta-feira"],
  ["fri", "Sexta-feira"],
  ["sat", "Sábado"],
  ["sun", "Domingo"],
];

/** Same convention as opening-hours.ts: an end not after its start crosses midnight. */
function formatInterval([start, end]: Interval): string {
  if (start === "00:00" && end === "24:00") return "Aberto 24 horas";
  if (end === "24:00" || end === "00:00") return `${start} à meia-noite`;
  if (end <= start) return `${start} às ${end} do dia seguinte`;
  return `${start} às ${end}`;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

export function formatWeeklyHours(hours: WeeklyHours): DayHours[] {
  return DAYS.map(([day, label]) => {
    const intervals = [...hours[day]].sort((a, b) => a[0].localeCompare(b[0]));
    return { day, label, text: intervals.length === 0 ? "Fechado" : joinList(intervals.map(formatInterval)) };
  });
}
