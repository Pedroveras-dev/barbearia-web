import Link from "next/link";

import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { PanelHaircutRow, PanelSlotSummary } from "@/server/db/tenant-haircut-admin";

import { StatusLabel } from "./status-label";

const KIND_LABEL: Record<PanelSlotSummary["kind"], string> = { cover: "capa", before: "antes", after: "depois" };
const NOTICES = { criado: null, excluido: "Corte excluído." } as const;

function photosLine(slots: PanelSlotSummary[]): string {
  if (slots.length === 0) return "Sem fotos.";
  const parts = slots.map((slot) => {
    const state = slot.source === "demo" ? "ilustração de demonstração" : slot.published ? "foto publicada" : "foto fora do site";
    return `${KIND_LABEL[slot.kind]}: ${state}`;
  });
  return `Fotos: ${parts.join("; ")}.`;
}

/** Panel list of the showcase: drafts included, in the public order. */
export function HaircutAdminList({ haircuts, notice }: { haircuts: PanelHaircutRow[]; notice: keyof typeof NOTICES | null }) {
  const message = notice ? NOTICES[notice] : null;
  return (
    <div className="flex flex-col gap-6">
      {message ? <Notice tone="success">{message}</Notice> : null}
      <div>
        <ButtonLink href="/painel/cortes/novo" size="lg">
          Novo corte
        </ButtonLink>
      </div>
      {haircuts.length === 0 ? (
        <Notice>Nenhum corte cadastrado. Crie o primeiro: ele começa como rascunho e só aparece no site depois de publicado.</Notice>
      ) : (
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {haircuts.map((haircut) => (
            <li key={haircut.id} className="relative flex flex-col gap-1.5 py-5">
              <h2 className="text-lead font-semibold">
                <Link href={`/painel/cortes/${haircut.id}`} className="rounded-ui underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline">
                  {haircut.name}
                </Link>
              </h2>
              <StatusLabel status={haircut.status === "published" ? "haircut_published" : "haircut_draft"} className="text-sm" />
              <p className="text-sm text-muted">
                {haircut.categoryLabel ? `Categoria ${haircut.categoryLabel}. ` : "Sem categoria. "}Posição {haircut.position}.
              </p>
              <p className="text-sm text-muted">{photosLine(haircut.slots)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function parseListNotice(value: string | string[] | undefined): keyof typeof NOTICES | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "excluido" ? "excluido" : null;
}
