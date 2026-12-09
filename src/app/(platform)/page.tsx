import type { Metadata } from "next";
import { Suspense } from "react";

import { PlatformHome } from "@/features/platform";
import { LoadingFallback } from "@/components/ui/loading-fallback";
import { buildMetadata, platformHost } from "@/server/seo";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ page: { kind: "platform-home" }, host: (await platformHost()) ?? "", path: "/" });
}

export default function PlatformHomePage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <PlatformHome />
    </Suspense>
  );
}
