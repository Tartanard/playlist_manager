"use client";

import { useSyncExternalStore } from "react";
import { field } from "@/components/ui/styles";
import { setThemePreference, subscribeTheme, themePreference, type ThemePreference } from "@/lib/theme";

export function ThemeToggle() {
  const preference = useSyncExternalStore(subscribeTheme, themePreference, () => "dark" as const);

  return (
    <select
      value={preference}
      onChange={(e) => setThemePreference(e.target.value as ThemePreference)}
      aria-label="Theme"
      className={`${field} h-8`}
    >
      <option value="system">System theme</option>
      <option value="light">Light theme</option>
      <option value="dark">Dark theme</option>
    </select>
  );
}
