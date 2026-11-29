import { connection } from "next/server";
import { Suspense } from "react";

import { getSiteEnv, type AppEnv } from "@/lib/site-env";

const TEXT: Record<Exclude<AppEnv, "production">, string> = {
  local: "Ambiente local — dados fictícios",
  staging: "Ambiente de teste (staging) — dados fictícios",
};

/**
 * Slim strip on top of every page outside production (PLATAFORMA.md §3), so
 * nobody mistakes a local or staging server for the real site. APP_ENV is read
 * at request time (after connection()): a build made in one environment and
 * started in another still shows the right one. Plain text, not an alert.
 */
export function EnvironmentBanner() {
  return (
    <Suspense fallback={null}>
      <Banner />
    </Suspense>
  );
}

async function Banner() {
  await connection();
  const { appEnv } = getSiteEnv();
  if (appEnv === "production") return null;
  return (
    <div className="border-b border-border bg-surface px-4 py-1.5 text-center text-sm text-foreground">
      <p>{TEXT[appEnv]}</p>
    </div>
  );
}
