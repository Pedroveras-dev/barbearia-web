import type { ReactNode } from "react";

import type { SlotView } from "../../panel-types";

export type StatusKey = SlotView["status"] | "haircut_published" | "haircut_draft";

/** Every state has its own words and its own pictogram, so color is never the only signal. */
const STATUS: Record<StatusKey, { text: string; icon: ReactNode }> = {
  empty: { text: "Sem foto", icon: <rect x="4.5" y="4.5" width="15" height="15" rx="2" strokeDasharray="3 2.5" /> },
  demo: { text: "Demonstração", icon: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="m4 16 4.5-4.5 4 4 2.5-2.5L20 18" /></> },
  needs_consent: { text: "Sem autorização — não aparece no site", icon: <><circle cx="12" cy="12" r="8.5" /><path d="M6 18 18 6" /></> },
  authorized: { text: "Autorizada — ainda não publicada", icon: <><path d="M12 3.5 19 6v5.5c0 4-3 7.5-7 9-4-1.5-7-5-7-9V6z" /><path d="m9 12 2 2 4-4" /></> },
  published: { text: "Publicada", icon: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z" /></> },
  unknown: { text: "Foto enviada — situação indisponível agora", icon: <><circle cx="12" cy="12" r="8.5" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 16.5h.01" /></> },
  haircut_published: { text: "Publicado no site", icon: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z" /></> },
  haircut_draft: { text: "Rascunho — não aparece no site", icon: <><path d="M5 19h4L19 9l-4-4L5 15z" /><path d="m13.5 6.5 4 4" /></> },
};

export function statusText(status: StatusKey): string {
  return STATUS[status].text;
}

export function StatusLabel({ status, className = "" }: { status: StatusKey; className?: string }) {
  const { text, icon } = STATUS[status];
  return (
    <span className={`inline-flex items-start gap-2 font-medium ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {icon}
      </svg>
      <span>{text}</span>
    </span>
  );
}
