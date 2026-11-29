/**
 * SEO essentials (T11). Pages call, inside `generateMetadata`:
 *   buildMetadata({ page, host: await shopHost(domain) ?? shop.host, path })
 * `host` must come from platformHost()/shopHost() (Host header only, port kept)
 * or from the shop getCurrentShop() validated. Private pages use
 * { kind: "private", title } and are always noindex. See PLATAFORMA.md §4.
 */
export type { BuildMetadata, MetadataInput, PageKind } from "./contract";
export { buildMetadata, rootMetadata } from "./metadata";
export { platformHost, shopHost } from "./request-host";
export { NOINDEX, isPrivatePath, robotsTagFor, robotsTxt } from "./robots";
