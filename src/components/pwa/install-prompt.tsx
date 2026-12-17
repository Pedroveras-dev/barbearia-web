"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const DISMISSED = "pwa-install-dispensado";

/**
 * Registers the shop's service worker and, when the browser offers it,
 * shows a discreet "install" bar. Nothing is shown on browsers without the
 * install event (the browser menu still installs it).
 */
export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      if (localStorage.getItem(DISMISSED) !== "1") setEvent(e as InstallEvent);
    };
    const onInstalled = () => setEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!event) return null;
  return (
    <aside aria-label="Instalar aplicativo" className="fixed inset-x-0 bottom-[var(--tabbar-h,0px)] z-40 border-t border-muted bg-background px-4 py-3">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
        <p>Instale o app para abrir a fila e a reserva mais rápido.</p>
        <div className="flex gap-2">
          <button
            type="button"
            className="min-h-11 rounded-ui px-4 font-semibold underline underline-offset-4"
            onClick={() => {
              localStorage.setItem(DISMISSED, "1");
              setEvent(null);
            }}
          >
            Agora não
          </button>
          <button
            type="button"
            className="min-h-11 rounded-ui bg-primary px-4 font-semibold text-on-primary"
            onClick={async () => {
              await event.prompt();
              setEvent(null);
            }}
          >
            Instalar
          </button>
        </div>
      </div>
    </aside>
  );
}
