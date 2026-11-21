import type { StaticImageData } from "next/image";

import barbaCapa from "./barba-capa.svg";
import corteClassico from "./corte-classico.svg";
import degradeAntes from "./degrade-antes.svg";
import degradeCapa from "./degrade-capa.svg";
import degradeDepois from "./degrade-depois.svg";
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
};

/** Intrinsic size shared by every demo SVG (4:3), passed explicitly to next/image. */
export const DEMO_ASSET_SIZE = { width: 400, height: 300 } as const;

export function findDemoAsset(key: string): StaticImageData | null {
  return Object.hasOwn(DEMO_ASSETS, key) ? DEMO_ASSETS[key] : null;
}
