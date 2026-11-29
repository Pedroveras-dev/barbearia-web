import type { Metadata } from "next";
import { Outfit } from "next/font/google";

import { EnvironmentBanner } from "@/features/platform";
import { rootMetadata } from "@/server/seo";

import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

// Default for every page: noindex unless production + SITE_INDEXING=allow
// (docs/claude/PLATAFORMA.md). Pages override it through generateMetadata.
export const metadata: Metadata = rootMetadata();

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${outfit.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <EnvironmentBanner />
        {children}
      </body>
    </html>
  );
}
