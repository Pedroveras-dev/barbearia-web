import type { GridSlot } from "../server/public";

const PERIODS = [
  { label: "Manhã", until: "12:00" },
  { label: "Tarde", until: "19:00" },
  { label: "Noite", until: "24:00" },
] as const;

/** Splits the day's starts into Manhã / Tarde / Noite by their local time ("HH:MM"). */
export function byPeriod(slots: GridSlot[]): { label: string; slots: GridSlot[] }[] {
  let from = "00:00";
  return PERIODS.map(({ label, until }) => {
    const inPeriod = slots.filter((s) => s.label >= from && s.label < until);
    from = until;
    return { label, slots: inPeriod };
  }).filter((p) => p.slots.length > 0);
}

/**
 * The day's times as a grid (Figma "horario"; it replaces the wheel): free
 * ones with a border, the chosen one in the shop's color, taken ones dashed
 * and crossed out (shape and text, not only color) and not selectable. Native
 * radios, so arrows, Tab and forms work as usual.
 */
export function TimeGrid({ name, slots, value, onChoose }: { name: string; slots: GridSlot[]; value: string | null; onChoose: (value: string) => void }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="sr-only">Horário</legend>
      {byPeriod(slots).map((period) => (
        <div key={period.label} role="group" aria-label={period.label} className="flex flex-col gap-2">
          <p aria-hidden="true" className="text-base font-semibold">
            {period.label}
          </p>
          <ul className="flex flex-wrap gap-2">
            {period.slots.map((slot) =>
              slot.free ? (
                <li key={slot.value}>
                  <label className="relative block">
                    <input type="radio" name={name} value={slot.value} checked={value === slot.value} onChange={() => onChoose(slot.value)} className="peer sr-only" />
                    <span className="flex h-12 w-[76px] cursor-pointer items-center justify-center rounded-ui border border-muted text-base font-semibold peer-checked:border-primary peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
                      {slot.label}
                    </span>
                  </label>
                </li>
              ) : (
                <li key={slot.value}>
                  <span className="flex h-12 w-[76px] items-center justify-center rounded-ui border border-dashed border-border text-base text-muted line-through">
                    {slot.label}
                    <span className="sr-only"> (ocupado)</span>
                  </span>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
      <p className="text-sm text-muted">Horários riscados já estão ocupados. Toque em um horário livre.</p>
    </fieldset>
  );
}
