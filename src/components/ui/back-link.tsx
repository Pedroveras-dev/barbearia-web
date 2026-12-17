import Link from "next/link";

/**
 * "Back" in the top-left corner: an arrow pointing left, 44 px (56 px in the
 * panel), with the destination read by screen readers ("Voltar para o painel").
 */
export function BackLink({ href, label, panel = false }: { href: string; label: string; panel?: boolean }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={`inline-flex ${panel ? "size-14" : "size-11"} shrink-0 items-center justify-center self-start rounded-ui border border-muted text-foreground hover:bg-surface`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5" />
        <path d="M12 19l-7-7 7-7" />
      </svg>
    </Link>
  );
}
