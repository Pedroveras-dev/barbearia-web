import type { ResolvedTheme } from "@/server/branding/theme";

export const ICON_SIZES = [192, 512] as const;
export type IconSize = (typeof ICON_SIZES)[number];

/** Web app manifest of ONE shop: its name and colors; the installed app opens on "cliente ou barbeiro?". Pure. */
export function shopManifest(shop: { name: string }, theme: ResolvedTheme) {
  return {
    name: shop.name,
    short_name: shop.name.length > 24 ? `${shop.name.slice(0, 23)}…` : shop.name,
    description: `Fila, cortes e reservas de ${shop.name}.`,
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/acesso",
    scope: "/",
    id: "/",
    display: "standalone",
    background_color: theme.colors.background,
    theme_color: theme.colors.primary,
    icons: ICON_SIZES.flatMap((size) => [
      { src: `/icone/${size}`, sizes: `${size}x${size}`, type: "image/png", purpose: "any" },
      { src: `/icone/${size}?maskable=1`, sizes: `${size}x${size}`, type: "image/png", purpose: "maskable" },
    ]),
  };
}

export const isIconSize = (value: string): value is `${IconSize}` => (ICON_SIZES as readonly number[]).map(String).includes(value);

/** Bump when sw.js changes: old caches are deleted on activation. */
export const SW_VERSION = "1";

/**
 * Service worker of a shop host. It caches ONLY the offline page and the
 * icons; every other request goes to the network and is never stored, so no
 * panel data, booking link or queue answer stays on the device. A navigation
 * without network shows the offline page.
 */
export function serviceWorkerSource(): string {
  return `"use strict";
const CACHE = "barbearia-shell-v${SW_VERSION}";
const SHELL = ["/offline", "/icone/192", "/icone/512"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline").then((r) => r || Response.error())));
    return;
  }
  const path = new URL(request.url).pathname;
  if (path === "/icone/192" || path === "/icone/512") {
    event.respondWith(fetch(request).catch(() => caches.match(path).then((r) => r || Response.error())));
  }
});
`;
}
