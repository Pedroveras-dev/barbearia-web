/**
 * URL slugs shared by the haircut contract (features) and data access (server):
 * lower-case ASCII letters and digits separated by single hyphens.
 */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "Barba & Bigode" → "barba-bigode"; accents removed. Empty when nothing usable remains. */
export function slugify(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const isSlug = (value: string, max: number) => value.length <= max && SLUG_PATTERN.test(value);
