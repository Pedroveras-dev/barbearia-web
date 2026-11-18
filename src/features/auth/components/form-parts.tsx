"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import type { ActionResult } from "../contracts";

export { TextField } from "@/components/ui/text-field";

export function SubmitButton({
  children,
  pending,
  pendingLabel,
  tall,
}: {
  children: ReactNode;
  pending: boolean;
  pendingLabel: string;
  tall?: boolean;
}) {
  return (
    <Button type="submit" size={tall ? "lg" : "md"} pending={pending} pendingLabel={pendingLabel}>
      {children}
    </Button>
  );
}

/** The live region exists before any error, so screen readers announce the message when it appears. */
export function FormMessage({ state }: { state: ActionResult<unknown> }) {
  return <div aria-live="assertive">{state && !state.ok ? <Notice tone="error">{state.error.message}</Notice> : null}</div>;
}
