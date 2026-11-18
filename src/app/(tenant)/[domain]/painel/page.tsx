import type { Metadata } from "next";
import { Suspense } from "react";

import { loadStaff, LogoutButton, requirePageSession, StaffManager } from "@/features/auth";

export const metadata: Metadata = { title: "Painel — Barbearia Web" };

export default function PanelPage({ params }: PageProps<"/[domain]/painel">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      <Suspense fallback={<p className="text-muted">Carregando painel…</p>}>
        <Panel params={params} />
      </Suspense>
    </main>
  );
}

async function Panel({ params }: Pick<PageProps<"/[domain]/painel">, "params">) {
  const { domain } = await params;
  const { shop, session } = await requirePageSession(domain);
  const staff = await loadStaff(session);
  const role = session.role === "owner" ? "Dono" : "Barbeiro";

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-muted">{shop.name}</p>
          <h1 className="text-2xl font-semibold">Painel</h1>
          <p>
            Conectado como <strong>{session.username}</strong> ({role})
          </p>
        </div>
        <LogoutButton />
      </header>
      <p className="rounded-md border border-muted p-3 text-muted">
        Fila, cortes e dados da barbearia chegam nas próximas entregas.
      </p>
      {staff ? <StaffManager members={staff} currentUserId={session.userId} /> : null}
    </>
  );
}
