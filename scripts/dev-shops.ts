/**
 * Fictitious development shops (local database only). Development commands
 * that change data refuse any other shop.
 */
export const DEV_SHOPS = [
  { slug: "barbearia-a", name: "Barbearia A (fictícia)", owner: "dono-a", haircuts: ["Corte A1 (exemplo)", "Corte A2 (exemplo)"], queue: "sempre-aberta" },
  { slug: "barbearia-b", name: "Barbearia B (fictícia)", owner: "dono-b", haircuts: ["Corte B1 (exemplo)"], queue: "sempre-aberta" },
  // Light base with a single shop color (docs/design.md, awaiting the team lead's evaluation).
  { slug: "barbearia-c", name: "Barbearia C (fictícia)", owner: "dono-c", haircuts: ["Corte C1 (exemplo)"], queue: "comercial" },
] as const;

export const DEV_SHOP_SLUGS: readonly string[] = DEV_SHOPS.map((shop) => shop.slug);
