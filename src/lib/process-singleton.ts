/**
 * One instance per Node.js process. Next.js bundles each route and layer
 * (Server Actions, Route Handlers, pages, proxy) separately, and a module may
 * be evaluated more than once in the same server; a plain module-level
 * variable would then exist in several copies. Seen in the production build
 * on 09/12: the panel's Server Action invalidated a different queue cache
 * than the one /api/fila read. Database pools, caches and limits that must be
 * shared by the whole process live here instead.
 */
const registry = globalThis as typeof globalThis & Record<symbol, unknown>;

export function processSingleton<T>(name: string, create: () => T): T {
  const key = Symbol.for(`barbearia-web:${name}`);
  if (!(key in registry)) registry[key] = create();
  return registry[key] as T;
}
