import Link from "next/link";

/** "‹ Voltar para o início" at the top of a public page (Figma "link/voltar-inicio"): 20 px chevron, underlined label, 44 px tall. */
export function TextBackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1 self-start rounded-ui text-base font-medium text-foreground underline underline-offset-4 hover:no-underline">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18 9 12l6-6" />
      </svg>
      {label}
    </Link>
  );
}
