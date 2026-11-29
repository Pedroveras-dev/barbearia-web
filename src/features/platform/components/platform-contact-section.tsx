import { buttonClasses } from "@/components/ui/button";

import type { PlatformContactLink } from "../contact";

/** Only the contact configured by the team; nothing at all otherwise (no placeholder). */
export function PlatformContactSection({ links }: { links: PlatformContactLink[] }) {
  if (links.length === 0) return null;
  return (
    <section aria-labelledby="contato" className="flex flex-col gap-4">
      <h2 id="contato" className="text-title font-semibold">
        Contato
      </h2>
      <p className="max-w-prose text-muted">Fale com a equipe da plataforma.</p>
      <ul className="flex flex-wrap gap-3">
        {links.map((link) => (
          <li key={link.kind}>
            <a href={link.href} className={buttonClasses("secondary", "md", "max-w-full break-all")}>
              <span>{link.label}</span>
              <span className="font-normal">{link.display}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
