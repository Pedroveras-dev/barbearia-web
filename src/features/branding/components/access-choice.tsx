import Image, { type StaticImageData } from "next/image";
import Link from "next/link";

import barberIcon from "../icons/escolha-barbeiro.svg";
import customerIcon from "../icons/escolha-cliente.svg";

/** One row of Figma A1 "escolhas": 40 px icon box, title 20/28, text, "›"; at least 112 px tall, lines above and below. */
function Choice({ href, title, text, icon }: { href: string; title: string; text: string; icon: StaticImageData }) {
  return (
    <Link href={href} className="flex min-h-28 items-center gap-4 border-b border-border py-5">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center">
        <Image src={icon} alt="" unoptimized />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-xl leading-7 font-semibold">{title}</span>
        <span className="text-base text-muted">{text}</span>
      </span>
      <span aria-hidden="true" className="font-urbano text-[1.875rem] leading-8 font-bold text-muted">
        ›
      </span>
    </Link>
  );
}

/**
 * "Como você quer entrar?" (Figma A1): the customer goes to the booking (no
 * login); the barber to the sign-in, which skips straight to the panel when
 * signed in.
 */
export function AccessChoice() {
  return (
    <nav aria-label="Como você quer entrar" className="flex flex-col border-t border-border">
      <Choice href="/reservar" title="Sou cliente" text="Ver a fila e reservar um horário" icon={customerIcon} />
      <Choice href="/entrar" title="Sou barbeiro" text="Entrar no painel: barbeiros e dono" icon={barberIcon} />
    </nav>
  );
}
