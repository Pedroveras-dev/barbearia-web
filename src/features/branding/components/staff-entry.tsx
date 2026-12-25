import Link from "next/link";

/**
 * "Entrar" in the header's top-right corner of the public pages (Figma
 * "top-bar" → entrar): 44 px, user icon + text, border in the secondary text
 * color. Over the home's opening photo it is white (`onPhoto`). It opens the
 * "Sou cliente / Sou barbeiro" choice; someone already signed in sees "Painel".
 */
export function StaffEntry({ signedIn = false, onPhoto = false }: { signedIn?: boolean; onPhoto?: boolean }) {
  return (
    <Link
      href={signedIn ? "/painel" : "/acesso"}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-ui border px-3 text-base font-semibold ${onPhoto ? "border-white/70 text-white" : "border-muted text-foreground"}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
      {signedIn ? "Painel" : "Entrar"}
    </Link>
  );
}
