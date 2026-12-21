import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-3 px-4 py-16">
      <h1 className="text-3xl font-semibold">Página não encontrada</h1>
      <p className="text-muted">O endereço acessado não existe ou não está mais disponível.</p>
      <p>
        <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">
          Ir para o início
        </Link>
      </p>
    </main>
  );
}
