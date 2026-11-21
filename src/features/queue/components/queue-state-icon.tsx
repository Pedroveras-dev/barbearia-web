import type { ReactNode } from "react";

import type { PublicQueueState } from "../types";

const PATHS: Record<PublicQueueState | "checking", ReactNode> = {
  closed: <path d="M8 8l8 8M16 8l-8 8" />,
  stale: <path d="M12 7.5v5.5M12 16.5h.01" />,
  paused: <path d="M10 8.5v7M14 8.5v7" />,
  empty: <path d="m8 12.5 2.5 2.5L16 9.5" />,
  normal: <path d="M12 7.5V12l3 2" />,
  full: <path d="M12 7.5V12l3 2M7 4.5l-2 2M17 4.5l2 2" />,
  checking: <path d="M12 7.5V12" />,
};

/** Decorative: the state is always written out next to it. */
export function QueueStateIcon({ state }: { state: PublicQueueState | "checking" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-1 size-7 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9.5" />
      {PATHS[state]}
    </svg>
  );
}
