"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { hasPassed, estimatedServerNow, type TimeAnchor } from "../deadline";
import type { PublicQueue, PublicQueueView } from "../types";

export type Snapshot = { view: PublicQueueView; serverNow: string };
/** live: server view still valid · checking: it may have expired, asking the server · failed: expired and the server could not answer. */
export type Phase = "live" | "checking" | "failed";

const CHECK_EVERY_MS = 15_000;
const POLL_EVERY_MS = 60_000;
const MAX_TIMEOUT_MS = 2_147_000_000;

/**
 * The public queue kept honest over time: the server decides the state; at
 * `changesAt` the view expires at once and the page asks the server again.
 * Returning to the tab, coming back online or restoring the page also
 * re-checks. Nothing here can renew the shop's report.
 */
export function useLiveQueue(initial: Snapshot, enabled = true): { view: PublicQueueView; phase: Phase; nowMs: number } {
  const [snapshot, setSnapshot] = useState(initial);
  const [phase, setPhase] = useState<Phase>("live");
  const [nowMs, setNowMs] = useState(() => Date.parse(initial.serverNow));
  const anchor = useRef<TimeAnchor | null>(null);
  const current = useRef(initial);
  const inFlight = useRef(false);

  const accept = useCallback((next: Snapshot) => {
    anchor.current = { serverNowMs: Date.parse(next.serverNow), perfAtReceipt: performance.now(), dateAtReceipt: Date.now() };
    current.current = next;
    setSnapshot(next);
    setNowMs(Date.parse(next.serverNow));
    setPhase("live");
  }, []);

  const expired = useCallback(() => {
    const a = anchor.current;
    const changesAt = current.current.view.changesAt;
    return a !== null && hasPassed(changesAt ? Date.parse(changesAt) : null, a, performance.now(), Date.now());
  }, []);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const response = await fetch("/api/fila", { cache: "no-store", headers: { accept: "application/json" } });
      const data = response.ok ? ((await response.json()) as PublicQueue) : null;
      if (data?.status !== "ok") throw new Error("queue unavailable");
      accept({ view: data.view, serverNow: data.serverNow });
    } catch {
      if (expired()) setPhase("failed");
    } finally {
      inFlight.current = false;
    }
  }, [accept, expired]);

  const check = useCallback(() => {
    const a = anchor.current;
    if (a) setNowMs(estimatedServerNow(a, performance.now(), Date.now()));
    if (expired()) {
      setPhase((p) => (p === "failed" ? p : "checking"));
      void refresh();
    }
  }, [expired, refresh]);

  useEffect(() => {
    anchor.current = { serverNowMs: Date.parse(initial.serverNow), perfAtReceipt: performance.now(), dateAtReceipt: Date.now() };
  }, [initial.serverNow]);

  // Exactly at changesAt (timers may be suspended in background tabs; the events below cover that).
  useEffect(() => {
    const a = anchor.current;
    const changesAt = snapshot.view.changesAt;
    if (!a || !changesAt) return;
    const wait = Date.parse(changesAt) - estimatedServerNow(a, performance.now(), Date.now());
    const timer = setTimeout(check, Math.min(Math.max(wait, 0) + 50, MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [snapshot, check]);

  useEffect(() => {
    if (!enabled) return;
    const wake = () => {
      check();
      if (document.visibilityState === "visible") void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    const tick = setInterval(check, CHECK_EVERY_MS);
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [check, refresh, enabled]);

  return { view: snapshot.view, phase, nowMs };
}
