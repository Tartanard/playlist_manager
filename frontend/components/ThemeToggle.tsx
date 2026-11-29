"use client";

import { useSyncExternalStore } from "react";
import { setThemePreference, subscribeTheme, themePreference, type ThemePreference } from "@/lib/theme";

export function ThemeToggle() {
  const preference = useSyncExternalStore(subscribeTheme, themePreference, () => "system" as const);

  return (
    <select
      value={preference}
      onChange={(e) => setThemePreference(e.target.value as ThemePreference)}
      aria-label="Theme"
      className="h-8 rounded-lg border border-foreground/20 bg-background px-2 text-sm"
    >
      <option value="system">System theme</option>
      <option value="light">Light theme</option>
      <option value="dark">Dark theme</option>
    </select>
  );
}
