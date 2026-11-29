/**
 * Visible on every public page of a fictitious shop (content.demo, T11), so a
 * visitor never mistakes demonstration data for a real business. Plain text,
 * not a live region: it does not change while the page is open.
 */
export function DemoShopLabel() {
  return (
    <p className="flex items-center gap-2 self-start rounded-ui border border-border bg-surface px-3 py-2 text-sm text-foreground">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 8h.01M11 12h1v5h1" />
      </svg>
      Barbearia fictícia — dados de demonstração
    </p>
  );
}
