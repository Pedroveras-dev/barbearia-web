import Link from "next/link";

/**
 * "Entrar" in the header's top-right corner of the public pages (Jp,
 * 17/12/2026: the footer link alone was hard to find). 44 px, icon + text.
 * It opens the "Sou cliente / Sou barbeiro" choice (Jp, 17/12/2026); someone
 * already signed in goes straight on to the panel from /entrar.
 */
export function StaffEntry() {
  return (
    <Link href="/acesso" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-ui border border-muted px-3 font-semibold hover:bg-surface">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </svg>
      Entrar
    </Link>
  );
}
