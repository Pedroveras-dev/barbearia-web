import { z } from "zod";

import { WEEKDAYS, type WeeklyHours, type Weekday } from "@/server/queue/opening-hours";

/**
 * Agenda configuration of a shop (pure, validated). Values from the guide:
 * 60 min minimum lead (Fase 2, 2.2) and up to 2 active bookings per phone
 * (2.3). Slot step and horizon are technical proposals, configurable per shop.
 */
export const agendaConfigSchema = z
  .object({
    version: z.literal(1),
    /** Guide 2.2: only slots at least this far ahead. */
    minLeadMinutes: z.number().int().min(0).max(24 * 60),
    /** Candidate start times every N minutes inside the barber's hours (proposal: 15). */
    slotStepMinutes: z.number().int().min(5).max(120),
    /** How many days ahead a customer may book (proposal: 30). */
    horizonDays: z.number().int().min(1).max(180),
    /** Guide 2.3: active bookings per phone in this shop. */
    maxActivePerPhone: z.number().int().min(1).max(10),
  })
  .strict();

export type AgendaConfig = Omit<z.infer<typeof agendaConfigSchema>, "version">;

/** Guide defaults; step and horizon are proposals to validate with the pilot. Used only when the team configures a shop. */
export const DEFAULT_AGENDA_CONFIG: AgendaConfig = { minLeadMinutes: 60, slotStepMinutes: 15, horizonDays: 30, maxActivePerPhone: 2 };

/** Stored config re-checked on read; missing or invalid means the agenda is OFF (nothing offered), never a guess. */
export function resolveAgendaConfig(stored: unknown): AgendaConfig | null {
  const parsed = agendaConfigSchema.safeParse(stored);
  if (!parsed.success) return null;
  return { minLeadMinutes: parsed.data.minLeadMinutes, slotStepMinutes: parsed.data.slotStepMinutes, horizonDays: parsed.data.horizonDays, maxActivePerPhone: parsed.data.maxActivePerPhone };
}

// ---------- barber weekly hours (same "HH:MM" format as the queue, no overnight) ----------

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const intervalSchema = z.tuple([z.string().regex(HHMM), z.string().regex(HHMM)]);
const hoursSchema = z
  .object(Object.fromEntries(WEEKDAYS.map((day) => [day, z.array(intervalSchema).max(4)])) as Record<Weekday, z.ZodArray<typeof intervalSchema>>)
  .strict();

/**
 * Barber working hours: up to 4 intervals per weekday, each start < end on the
 * same day (a barber shift never crosses midnight here), no overlaps.
 */
export function parseBarberHours(raw: unknown): { ok: true; hours: WeeklyHours } | { ok: false; issues: string[] } {
  const parsed = hoursSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map((i) => i.path.join(".") || i.message) };
  const issues: string[] = [];
  for (const day of WEEKDAYS) {
    const spans = parsed.data[day].map(([s, e]) => [toMinutes(s), toMinutes(e)] as const).sort((a, b) => a[0] - b[0]);
    spans.forEach(([s, e], i) => {
      if (e <= s) issues.push(`${day}.${i}: o fim precisa ser depois do início`);
      const next = spans[i + 1];
      if (next && next[0] < e) issues.push(`${day}.${i}: sobrepõe outro intervalo`);
    });
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, hours: parsed.data };
}

export const EMPTY_WEEK: WeeklyHours = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };

/** Stored hours re-checked on read: invalid means "no hours" (nothing offered), never a guess. */
export function resolveBarberHours(stored: unknown): WeeklyHours {
  const parsed = parseBarberHours(stored);
  return parsed.ok ? parsed.hours : EMPTY_WEEK;
}

export { toMinutes as hhmmToMinutes };
