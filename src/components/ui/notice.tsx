import type { ReactNode } from "react";

type Tone = "info" | "success" | "error";

const TONE: Record<Tone, { border: string; label: string; icon: ReactNode }> = {
  info: { border: "border-foreground", label: "Aviso", icon: <path d="M12 8h.01M11 12h1v5h1" /> },
  success: { border: "border-success", label: "Sucesso", icon: <path d="m8 12.5 2.5 2.5L16 9.5" /> },
  error: { border: "border-danger", label: "Erro", icon: <path d="M12 7.5v5.5M12 16.5h.01" /> },
};

/**
 * Status message: text plus icon and a colored edge, never color alone.
 * Errors are announced (role="alert"); other tones are polite status updates.
 */
export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  const style = TONE[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} data-saved={tone === "success" ? "" : undefined} className={`flex gap-3 rounded-ui border-l-4 bg-surface p-3 ${style.border}`}>
      {/* Success draws its check (the "saved" animation, Jp 17/12/2026); globals.css, off with reduced motion. */}
      <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9.5" />
        {style.icon}
      </svg>
      <p>
        <span className="sr-only">{style.label}: </span>
        {children}
      </p>
    </div>
  );
}
