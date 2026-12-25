import type { StaticImageData } from "next/image";

import type { DemoArt } from "@/server/branding/content";

import riscadoAbertura from "./riscado-abertura.webp";
import riscadoPalavra from "./riscado-palavra.svg";
import riscadoSimbolo from "./riscado-simbolo.svg";

/**
 * Art of the demonstration shop drawn in the Figma prototype (Riscado): the
 * opening photo (AI-generated in the Figma, marked there to be replaced before
 * showing to clients), the white symbol for the monogram and the wordmark.
 */
export type ShopArt = { opening: StaticImageData; symbol: StaticImageData; wordmark: StaticImageData };

const ARTS: Readonly<Record<DemoArt, ShopArt>> = {
  riscado: { opening: riscadoAbertura, symbol: riscadoSimbolo, wordmark: riscadoPalavra },
};

export function demoArtOf(key: DemoArt | undefined): ShopArt | null {
  return key ? ARTS[key] : null;
}
