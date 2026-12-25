import type { Metadata } from "next";
import { Archivo_Narrow, IBM_Plex_Mono, Outfit } from "next/font/google";

import { EnvironmentBanner } from "@/features/platform";
import { rootMetadata } from "@/server/seo";

import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

// Figma "Barbearia Web — Protótipo Rodada 1": Archivo Narrow Bold is the identity
// face (shop name, public titles, sign numbers); Outfit stays for the interface.
// The Pix "copia e cola" code (Figma C9), the only monospaced text.
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", weight: ["400"], subsets: ["latin"], preload: false });

const archivoNarrow = Archivo_Narrow({
  variable: "--font-archivo-narrow",
  weight: ["700"],
  subsets: ["latin"],
});

// Default for every page: noindex unless production + SITE_INDEXING=allow
// (docs/claude/PLATAFORMA.md). Pages override it through generateMetadata.
export const metadata: Metadata = rootMetadata();

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${outfit.variable} ${archivoNarrow.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <EnvironmentBanner />
        {children}
      </body>
    </html>
  );
}
