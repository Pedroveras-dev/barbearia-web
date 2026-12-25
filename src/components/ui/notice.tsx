import type { ReactNode } from "react";

type Tone = "info" | "alert" | "success" | "error";

// Figma "notice" (Design System): tinted background and text per kind, 24 px Lucide icon
// (2 px stroke), radius 12, padding 12/16; optional title (Label 16/24) above the text (14/20).
const TONE: Record<Tone, { box: string; label: string; icon: ReactNode }> = {
  info: { box: "bg-info-bg text-info-fg", label: "Aviso", icon: <><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></> },
  alert: { box: "bg-alert-bg text-alert-fg", label: "Atenção", icon: <><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></> },
  success: { box: "bg-success-bg text-success-fg", label: "Sucesso", icon: <><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></> },
  error: { box: "bg-error-bg text-error-fg", label: "Erro", icon: <><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></> },
};

/**
 * Status message: text plus icon, never color alone. Errors are announced
 * (role="alert"); other tones are polite status updates.
 */
export function Notice({ tone = "info", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  const style = TONE[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} data-saved={tone === "success" ? "" : undefined} className={`flex items-start gap-3 rounded-card px-4 py-3 ${style.box}`}>
      {/* Success draws its check (the "saved" animation, Jp 17/12/2026); globals.css, off with reduced motion. */}
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {style.icon}
      </svg>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="sr-only">{style.label}: </span>
        {title ? <p className="text-base leading-6 font-medium">{title}</p> : null}
        <div className={title ? "text-sm leading-5" : "text-base leading-6"}>{children}</div>
      </div>
    </div>
  );
}
