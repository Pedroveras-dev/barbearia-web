import type { Metadata } from "next";
import { Suspense } from "react";

import { PlatformHome } from "@/features/platform";
import { buildMetadata, platformHost } from "@/server/seo";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ page: { kind: "platform-home" }, host: (await platformHost()) ?? "", path: "/" });
}

export default function PlatformHomePage() {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-muted">Carregando…</p>}>
      <PlatformHome />
    </Suspense>
  );
}
