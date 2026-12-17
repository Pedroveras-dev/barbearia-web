import { PanelTabBar } from "@/components/ui/tab-bar";

/** Every panel screen keeps the same bottom navigation: Hoje, Marcar, Site, Ajustes (Jp, 17/12/2026). */
export default function PanelLayout({ children }: LayoutProps<"/[domain]/painel">) {
  return (
    <>
      {children}
      <PanelTabBar />
    </>
  );
}
