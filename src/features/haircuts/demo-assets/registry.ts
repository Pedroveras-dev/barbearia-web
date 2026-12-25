import type { StaticImageData } from "next/image";

import barbaCapa from "./barba-capa.svg";
import corteClassico from "./corte-classico.svg";
import degradeAntes from "./degrade-antes.svg";
import degradeCapa from "./degrade-capa.svg";
import degradeDepois from "./degrade-depois.svg";
import fotoBarbaCompleta from "./foto-barba-completa.webp";
import fotoBuzzCut from "./foto-buzz-cut.webp";
import fotoDegradeBaixo from "./foto-degrade-baixo.webp";
import fotoDegradeNavalhado from "./foto-degrade-navalhado.webp";
import fotoSocialClassico from "./foto-social-classico.webp";
import socialCapa from "./social-capa.svg";

/**
 * Demonstration illustrations (T09): original, minimal SVGs made for this
 * project, no real people. Static imports are emitted under /_next/static,
 * which the tenant proxy never rewrites, so they are the same for every shop.
 * Uploaded photos arrive with T10; any key not listed here renders no image.
 */
const DEMO_ASSETS: Readonly<Record<string, StaticImageData>> = {
  "demo:corte-classico": corteClassico,
  "demo:degrade-capa": degradeCapa,
  "demo:degrade-antes": degradeAntes,
  "demo:degrade-depois": degradeDepois,
  "demo:barba-capa": barbaCapa,
  "demo:social-capa": socialCapa,
  // Demo photos of the Figma prototype "Barbearia Web — Protótipo Rodada 1" (Riscado). The Figma
  // marks them as AI-generated demonstration images, to be replaced before showing to clients.
  "demo:foto-degrade-baixo": fotoDegradeBaixo,
  "demo:foto-degrade-navalhado": fotoDegradeNavalhado,
  "demo:foto-social-classico": fotoSocialClassico,
  "demo:foto-buzz-cut": fotoBuzzCut,
  "demo:foto-barba-completa": fotoBarbaCompleta,
};


export function findDemoAsset(key: string): StaticImageData | null {
  return Object.hasOwn(DEMO_ASSETS, key) ? DEMO_ASSETS[key] : null;
}
