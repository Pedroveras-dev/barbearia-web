import { headers } from "next/headers";

import { BrandLine } from "@/components/ui/brand-line";
import { getSiteEnv } from "@/lib/site-env";

import { platformContactLinks } from "../contact";
import { loadDemoShops } from "../server/demo-shops";
import { DemoShopsSection } from "./demo-shops-section";
import { PhaseOneFeatures } from "./phase-one-features";
import { PlatformContactSection } from "./platform-contact-section";

/**
 * Platform page (T11, bloco 1.6 do guia), on the same light base as the shops.
 * Request-time on purpose: name, contact and demo links come from the server
 * environment of the running instance, and demo links from its Host header.
 */
export async function PlatformHome() {
  const rawHost = (await headers()).get("host");
  const site = getSiteEnv();
  const demoShops = await loadDemoShops(rawHost, site);

  return (
    <>
      <header className="border-b border-border bg-background">
        <BrandLine />
        <div className="mx-auto flex w-full max-w-3xl items-center px-4 py-4">
          <p className="min-h-11 content-center font-semibold">{site.platformName}</p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-14 px-4 py-14 sm:gap-20 sm:py-24">
        <section aria-labelledby="plataforma" className="flex flex-col gap-4">
          <h1 id="plataforma" className="text-display font-semibold sm:text-6xl">
            {site.platformName}
          </h1>
          <p className="max-w-prose text-lead">
            Sites para barbearias. Cada uma ganha um site com a própria identidade, a vitrine dos cortes e a situação da fila informada pela
            equipe.
          </p>
          <p className="text-muted">Primeira fase em desenvolvimento.</p>
        </section>
        <PhaseOneFeatures />
        <DemoShopsSection shops={demoShops} />
        <PlatformContactSection links={platformContactLinks(site.contact)} />
      </main>
      <footer className="mt-auto border-t border-border">
        <p className="mx-auto w-full max-w-3xl px-4 py-8 text-sm text-muted">{site.platformName}. Plataforma em desenvolvimento.</p>
      </footer>
    </>
  );
}
