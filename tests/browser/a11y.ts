import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const PORT = 3199;
// *.localhost: Chrome resolves it to this machine and treats it as a secure context,
// so the Secure __Host- session cookie works over plain HTTP in the test.
export const ROOT_DOMAIN = "localhost";
export const shopUrl = (shop: "a" | "b", path = "/") => `http://${shop}.${ROOT_DOMAIN}:${PORT}${path}`;
export const platformUrl = (path = "/") => `http://${ROOT_DOMAIN}:${PORT}${path}`;

/** WCAG 2.1 A and AA rules of axe-core; any violation fails with its id and the offending nodes. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, "violações de acessibilidade (axe-core)").toEqual([]);
}

/** No horizontal scroll at the current viewport (360 px in this project). */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "rolagem horizontal").toBeLessThanOrEqual(0);
}

/**
 * Interactive targets inside <main> are at least `min` px tall and wide
 * (44 px on public pages, 56 px on the barber panel). Inline links inside
 * running text are exempt, as WCAG 2.5.8 allows.
 */
export async function expectTouchTargets(page: Page, min: number): Promise<void> {
  const small = await page.evaluate((minSize) => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("main a[href], main button, main input:not([type=hidden]), main select, main textarea"));
    return nodes
      .filter((el) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || el.closest("dialog:not([open])")) return false;
        if (el.tagName === "A" && style.display === "inline" && el.parentElement?.closest("p, li")) return false;
        if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) return false;
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.height < minSize - 0.5 || box.width < minSize - 0.5);
      })
      .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 40)}"`);
  }, min);
  expect(small, `alvos de toque menores que ${min} px`).toEqual([]);
}

/** The focused element shows a visible outline (the design uses a 3 px focus ring). */
export async function expectVisibleFocus(page: Page): Promise<void> {
  const outline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return 0;
    const style = getComputedStyle(el);
    return style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth);
  });
  expect(outline, "contorno de foco visível").toBeGreaterThanOrEqual(2);
}
