import type { ReactNode } from "react";

export function Card({ children, className = "", labelledBy }: { children: ReactNode; className?: string; labelledBy?: string }) {
  return (
    <section aria-labelledby={labelledBy} className={`rounded-card border border-border bg-surface p-5 ${className}`}>
      {children}
    </section>
  );
}
