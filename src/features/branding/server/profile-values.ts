import "server-only";

import { formatBrPhone } from "@/lib/br-phone";
import { tenantDb } from "@/server/db/tenant";
import { resolveQueueSettings, WEEKDAYS } from "@/server/queue/opening-hours";
import type { HostShop } from "@/server/tenant/resolve";

import { resolveContent } from "@/server/branding/content";

import type { HoursValues, ProfileValues } from "../components/shop-profile-editor";

const LABELS: Record<string, string> = { sun: "Domingo", mon: "Segunda-feira", tue: "Terça-feira", wed: "Quarta-feira", thu: "Quinta-feira", fri: "Sexta-feira", sat: "Sábado" };
const ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Current values for the owner's editor (private panel: the shop's own data, read by tenantDb). */
export async function loadProfileValues(shop: HostShop): Promise<{ profile: ProfileValues; hours: HoursValues }> {
  const db = tenantDb(shop.id);
  const [branding, settings] = await Promise.all([db.branding.get(), db.queue.getSettings()]);
  const content = resolveContent(branding?.content);
  const queue = resolveQueueSettings(settings);
  return {
    profile: {
      tagline: content.tagline ?? "",
      about: content.about ?? "",
      neighborhood: content.neighborhood ?? "",
      address: content.address ?? "",
      whatsapp: content.whatsapp ? (formatBrPhone(content.whatsapp) ?? "") : "",
      phone: content.phone ? (formatBrPhone(content.phone) ?? "") : "",
    },
    hours: {
      days: ORDER.filter((d) => WEEKDAYS.includes(d)).map((day) => ({ day, label: LABELS[day]!, value: (queue?.hours[day] ?? []).map(([a, b]) => `${a}-${b}`).join(", ") })),
      threshold: queue ? String(queue.fullThresholdMinutes) : "",
    },
  };
}
