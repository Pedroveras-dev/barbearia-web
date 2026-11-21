import type { QueueView } from "@/server/queue/display-state";

import type { PublicQueueView } from "./types";

const TIME_ZONE = "America/Fortaleza";
const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit" });
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** "às 14:05 (há 12 min)" on the same local day; "em 22/11 às 18:40" otherwise. `nowMs` is server-anchored time. */
export function describeUpdate(updatedAtIso: string, nowMs: number): string {
  const updatedAt = new Date(updatedAtIso);
  const clock = time.format(updatedAt);
  if (ymd.format(updatedAt) !== ymd.format(new Date(nowMs))) return `em ${day.format(updatedAt)} às ${clock}`;
  const minutes = Math.floor((nowMs - updatedAt.getTime()) / 60_000);
  return `às ${clock} (${minutes < 1 ? "agora há pouco" : `há ${minutes} min`})`;
}

/** Picks the public fields explicitly (no spreading), so nothing private can leak by accident. */
export function toPublicView(view: QueueView): PublicQueueView {
  const changesAt = view.changesAt ? view.changesAt.toISOString() : null;
  switch (view.state) {
    case "closed":
      return { state: "closed", changesAt };
    case "stale":
      return { state: "stale", reason: view.reason, updatedAt: view.updatedAt ? view.updatedAt.toISOString() : null, changesAt };
    case "paused":
    case "empty":
      return { state: view.state, updatedAt: view.updatedAt.toISOString(), changesAt };
    case "normal":
    case "full":
      return { state: view.state, waitMinutes: view.waitMinutes, updatedAt: view.updatedAt.toISOString(), changesAt };
  }
}
