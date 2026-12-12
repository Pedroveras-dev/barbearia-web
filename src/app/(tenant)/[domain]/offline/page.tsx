import type { Metadata } from "next";

import { buildMetadata } from "@/server/seo";

export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Sem conexão" }, host: "", path: "/offline" });

/** Shown by the service worker when a page cannot be loaded. Static: no shop data, no stale queue. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-16">
      <h1 className="text-title font-semibold">Sem conexão</h1>
      <p className="max-w-prose">
        Não foi possível carregar a página. A fila e os horários só aparecem com internet, para nunca mostrar uma informação velha como se fosse de agora.
      </p>
      <p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- offline, a full reload is what retries the network */}
        <a href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Tentar de novo
        </a>
      </p>
    </main>
  );
}
