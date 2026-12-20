"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type TabIcon = "today" | "add" | "site" | "settings";
type Tab = { href: string; label: string; icon: TabIcon; match: (path: string) => boolean };

const SETTINGS = ["/painel/agenda", "/painel/barbearia", "/painel/cortes", "/painel/divulgar", "/painel/seguranca"];
const PANEL_TABS: Tab[] = [
  { href: "/painel", label: "Hoje", icon: "today", match: (p) => p === "/painel" || p.startsWith("/painel/reserva/") },
  { href: "/painel/agenda/nova-reserva", label: "Marcar", icon: "add", match: (p) => p.startsWith("/painel/agenda/nova-reserva") },
  { href: "/", label: "Site", icon: "site", match: () => false },
  { href: "/painel/agenda", label: "Ajustes", icon: "settings", match: (p) => !p.startsWith("/painel/agenda/nova-reserva") && SETTINGS.some((r) => p.startsWith(r)) },
];

const PATHS: Record<TabIcon, string[]> = {
  today: ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  add: ["M12 8v8", "M8 12h8", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"],
  site: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M3 12h18", "M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"],
  settings: ["M4 6h10", "M18 6h2", "M4 12h4", "M12 12h8", "M4 18h12", "M20 18h0", "M16 4v4", "M10 10v4", "M18 16v4"],
};

/**
 * Bottom navigation of the panel (Jp, 17/12/2026: fewer taps). Fixed to the
 * bottom on every screen size, 64 px tall, current tab marked with
 * aria-current and a heavier label, not by color alone.
 */
export function PanelTabBar() {
  const path = usePathname();
  const tabs = PANEL_TABS;
  return (
    <>
      <nav aria-label="Navegação do painel" data-tabbar="" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto grid max-w-3xl" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((tab) => {
            const current = tab.match(path);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 text-sm ${current ? "font-semibold text-foreground" : "text-muted hover:text-foreground"}`}
                >
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full ${current ? "bg-surface" : ""}`}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={current ? 2.25 : 1.75} strokeLinecap="round" strokeLinejoin="round">
                      {PATHS[tab.icon].map((d) => (
                        <path key={d} d={d} />
                      ))}
                    </svg>
                  </span>
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
