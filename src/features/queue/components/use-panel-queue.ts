"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { PanelQueueDto } from "../contracts";
import { estimatedServerNow, type TimeAnchor } from "../deadline";

export type RefreshOutcome = { kind: "ok"; data: PanelQueueDto } | { kind: "signed_out" } | { kind: "forbidden" } | { kind: "offline" };

const POLL_EVERY_MS = 60_000;
const TICK_MS = 30_000;
const MAX_TIMEOUT_MS = 2_147_000_000;

/**
 * Private panel data kept current without renewing anything: it only reads
 * GET /api/painel/fila (which does not record session activity). Re-reads at
 * the reminder instant, when the public view changes (changesAt), on return to
 * the tab, on reconnect, on page restore and every 60 s while visible.
 */
export function usePanelQueue(initial: PanelQueueDto, onBackground: (outcome: RefreshOutcome) => void) {
  const [data, setData] = useState(initial);
  const [nowMs, setNowMs] = useState(() => Date.parse(initial.serverNow));
  const anchor = useRef<TimeAnchor | null>(null);
  const background = useRef(onBackground);

  useEffect(() => {
    background.current = onBackground;
  }, [onBackground]);

  const accept = useCallback((next: PanelQueueDto) => {
    anchor.current = { serverNowMs: Date.parse(next.serverNow), perfAtReceipt: performance.now(), dateAtReceipt: Date.now() };
    setData(next);
    setNowMs(Date.parse(next.serverNow));
  }, []);

  const refresh = useCallback(async (): Promise<RefreshOutcome> => {
    try {
      const response = await fetch("/api/painel/fila", { cache: "no-store", headers: { accept: "application/json" } });
      if (response.status === 401) return { kind: "signed_out" };
      if (response.status === 403) return { kind: "forbidden" };
      if (!response.ok) return { kind: "offline" };
      const next = (await response.json()) as PanelQueueDto;
      accept(next);
      return { kind: "ok", data: next };
    } catch {
      return { kind: "offline" };
    }
  }, [accept]);

  const inFlight = useRef(false);
  const refreshInBackground = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      background.current(await refresh());
    } finally {
      inFlight.current = false;
    }
  }, [refresh]);

  useEffect(() => {
    anchor.current = { serverNowMs: Date.parse(initial.serverNow), perfAtReceipt: performance.now(), dateAtReceipt: Date.now() };
    const tick = setInterval(() => {
      if (anchor.current) setNowMs(estimatedServerNow(anchor.current, performance.now(), Date.now()));
    }, TICK_MS);
    return () => clearInterval(tick);
  }, [initial.serverNow]);

  // Exactly when the reminder becomes due or the public view changes.
  useEffect(() => {
    const a = anchor.current;
    if (!a) return;
    const now = estimatedServerNow(a, performance.now(), Date.now());
    const instants = [data.reminderAt, data.view?.changesAt].filter((v): v is string => Boolean(v)).map(Date.parse).filter((t) => t > now);
    const timers = instants.map((t) => setTimeout(() => void refreshInBackground(), Math.min(t - now + 500, MAX_TIMEOUT_MS)));
    return () => timers.forEach(clearTimeout);
  }, [data, refreshInBackground]);

  useEffect(() => {
    const wake = () => void refreshInBackground();
    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") wake();
    }, POLL_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      clearInterval(poll);
    };
  }, [refreshInBackground]);

  return { data, nowMs, accept, refresh };
}
