import Link from "next/link";
import type { ReactNode } from "react";

import { RazorMark } from "@/components/ui/razor-mark";

function Choice({ href, title, text, icon }: { href: string; title: string; text: string; icon: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-28 items-center gap-4 rounded-card border-2 border-border bg-surface p-5 hover:border-foreground">
      <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-card bg-primary text-on-primary">
        {icon}
      </span>
      <span className="flex flex-1 flex-col gap-1">
        <span className="text-xl font-semibold">{title}</span>
        <span className="text-muted">{text}</span>
      </span>
      <span aria-hidden="true" className="text-2xl text-muted">
        ›
      </span>
    </Link>
  );
}

/**
 * "Cliente ou barbeiro?" (Jp, 17/12/2026): the first choice of the installed
 * app and of the "Entrar" button. The customer goes to the booking (no login);
 * the barber to the sign-in, which skips straight to the panel when signed in.
 */
export function AccessChoice() {
  return (
    <nav aria-label="Como você quer entrar" className="flex flex-col gap-4">
      <Choice
        href="/reservar"
        title="Sou cliente"
        text="Ver a fila e reservar um horário"
        icon={
          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </svg>
        }
      />
      <Choice
        href="/minhas-reservas"
        title="Minhas reservas"
        text="Ver, cancelar e acompanhar a agenda de hoje"
        icon={
          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        }
      />
      <Choice href="/entrar" title="Sou barbeiro" text="Entrar no painel da barbearia" icon={<RazorMark className="size-10" />} />
    </nav>
  );
}
