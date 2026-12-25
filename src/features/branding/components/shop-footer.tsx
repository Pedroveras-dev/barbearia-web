/**
 * Site footer (Figma C1 "rodape" and C2 "footer"): the shop's name and one
 * line below it, e.g. the address, or "Site feito com Régua Certa" on the home.
 */
export function ShopFooter({ name, line }: { name: string; line?: string | null }) {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-1 px-4 pt-6 pb-8">
        <p className="text-base font-medium">{name}</p>
        {line ? <p className="text-sm text-muted">{line}</p> : null}
      </div>
    </footer>
  );
}
