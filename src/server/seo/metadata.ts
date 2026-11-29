import type { Metadata } from "next";

import { getSiteEnv, type SiteEnv } from "@/lib/site-env";

import { parseAuthority } from "./authority";
import type { MetadataInput, PageKind } from "./contract";

/**
 * Page metadata (T11, "SEO essencial"). Pure: everything comes from the input
 * (validated host, stored shop text) and the site environment, injectable for
 * tests. Descriptions use only stored text or a neutral sentence — never an
 * invented commercial claim. Rules in docs/claude/PLATAFORMA.md §4.
 */
const DESCRIPTION_MAX = 160;
const DEMO_SUFFIX = " (demonstração)";
const NOINDEX = { index: false, follow: false } as const;
const INDEX = { index: true, follow: true } as const;

export function buildMetadata(input: MetadataInput, env: SiteEnv = getSiteEnv()): Metadata {
  const { page } = input;
  if (page.kind === "private") {
    // Never indexable and no canonical: these pages are not meant to be found.
    return { title: `${clean(page.title)} — ${env.platformName}`, robots: { ...NOINDEX } };
  }
  const canonical = canonicalUrl(input.host, input.path, env);
  return {
    title: titleOf(page, env),
    description: describe(page),
    robots: env.indexable ? { ...INDEX } : { ...NOINDEX },
    ...(canonical ? { alternates: { canonical } } : {}),
  };
}

/** Root layout default: platform name; noindex unless indexable. Pages override it. */
export function rootMetadata(env: SiteEnv = getSiteEnv()): Metadata {
  return {
    title: env.platformName,
    description: platformDescription(),
    robots: env.indexable ? { ...INDEX } : { ...NOINDEX },
  };
}

function titleOf(page: Exclude<PageKind, { kind: "private" }>, env: SiteEnv): string {
  switch (page.kind) {
    case "platform-home":
      return env.platformName;
    case "shop-home":
      return clean(page.shopName);
    case "shop-catalog":
      return page.categoryLabel ? `${clean(page.shopName)} — Cortes: ${clean(page.categoryLabel)}` : `${clean(page.shopName)} — Cortes`;
    case "shop-haircut":
      return `${clean(page.haircutName)} — ${clean(page.shopName)}`;
  }
}

function describe(page: Exclude<PageKind, { kind: "private" }>): string {
  switch (page.kind) {
    case "platform-home":
      return platformDescription();
    case "shop-home": {
      const stored = [page.tagline, page.neighborhood].map((text) => (text ? sentence(text) : "")).filter(Boolean);
      return withDemo(stored.length > 0 ? stored.join(" ") : `Cortes e informações de ${clean(page.shopName)}.`, page.demo);
    }
    case "shop-catalog": {
      const category = page.categoryLabel ? ` na categoria ${clean(page.categoryLabel)}` : "";
      return withDemo(`Cortes de ${clean(page.shopName)}${category}.`, page.demo);
    }
    case "shop-haircut":
      return withDemo(
        page.description ? sentence(page.description) : `${clean(page.haircutName)} na vitrine de cortes de ${clean(page.shopName)}.`,
        page.demo,
      );
  }
}

/** What Phase 1 delivers (PLATAFORMA.md §1): no price, no future feature. */
function platformDescription(): string {
  return "Sites para barbearias, com vitrine de cortes e informação sobre a fila.";
}

/**
 * Absolute canonical URL: http locally, https elsewhere; host already
 * validated by the caller and checked again here. Anything doubtful → none.
 */
function canonicalUrl(host: string, path: string, env: SiteEnv): string | undefined {
  const authority = parseAuthority(host);
  if (!authority) return undefined;
  if (!/^\/(?![/\\])[^\s\\]*$/.test(path)) return undefined;
  const scheme = env.appEnv === "local" ? "http" : "https";
  const origin = new URL(`${scheme}://${authority.port ? `${authority.hostname}:${authority.port}` : authority.hostname}`);
  const url = new URL(path, origin);
  return url.origin === origin.origin ? url.toString() : undefined;
}

function withDemo(text: string, demo: boolean): string {
  const budget = DESCRIPTION_MAX - (demo ? DEMO_SUFFIX.length : 0);
  return `${truncate(text, budget)}${demo ? DEMO_SUFFIX : ""}`;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

function sentence(text: string): string {
  const value = clean(text);
  return /[.!?…]$/.test(value) ? value : `${value}.`;
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
