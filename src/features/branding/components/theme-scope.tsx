import type { CSSProperties, ReactNode } from "react";

import { themeCssVariables, type ResolvedTheme } from "@/server/branding/theme";

/**
 * Applies a resolved theme to its subtree through the fixed --bw-* variables.
 * Values are validated hex colors and rem lengths, so no shop-provided CSS
 * ever reaches the page.
 */
export function ThemeScope({ theme, children }: { theme: ResolvedTheme; children: ReactNode }) {
  const style = { ...themeCssVariables(theme), colorScheme: theme.mode } as CSSProperties;
  return (
    <div data-shop-theme={theme.mode} style={style} className="flex min-h-full flex-1 flex-col bg-background text-foreground">
      {children}
    </div>
  );
}
