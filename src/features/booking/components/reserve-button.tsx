import Link from "next/link";

import { buttonClasses } from "@/components/ui/button";
import { CalendarIcon } from "@/components/ui/calendar-icon";

/** "Reservar horário" with the calendar icon, 56 px, full width (Figma C2 "cta" and C3 "acoes"). */
export function ReserveButton({ href = "/reservar" }: { href?: string }) {
  return (
    <Link href={href} data-press="" className={buttonClasses("primary", "lg", "w-full")}>
      <CalendarIcon />
      Reservar horário
    </Link>
  );
}
