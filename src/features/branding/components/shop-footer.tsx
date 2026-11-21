import Link from "next/link";

export function ShopFooter({ name }: { name: string }) {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>{name}. Site em desenvolvimento.</p>
        <Link href="/entrar" className="min-h-11 content-center underline underline-offset-4 hover:no-underline">
          Acesso da equipe
        </Link>
      </div>
    </footer>
  );
}
