/** "system" follows the setting of the device. The resolved theme is on <html data-theme>. */
export type ThemePreference = "system" | "light" | "dark";

const KEY = "theme";
const DARK = "(prefers-color-scheme: dark)";
const CHANGED = "themechange";

/** Runs in <head>, before the first paint (no flash of the wrong theme). */
export const themeScript = `(function(){var t;try{t=localStorage.getItem("${KEY}")}catch(e){}
if(t!=="light"&&t!=="dark")t=matchMedia("${DARK}").matches?"dark":"light";
document.documentElement.setAttribute("data-theme",t)})()`;

// used when the browser refuses localStorage
let fallback: ThemePreference = "system";

export function themePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return fallback;
  }
}

export function resolvedTheme(): "light" | "dark" {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function apply() {
  const preference = themePreference();
  const system = window.matchMedia(DARK).matches ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", preference === "system" ? system : preference);
}

export function setThemePreference(preference: ThemePreference) {
  fallback = preference;
  try {
    if (preference === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, preference);
  } catch {
    // kept in memory only
  }
  apply();
  window.dispatchEvent(new Event(CHANGED));
}

/** For useSyncExternalStore: the choice, the device setting or another tab changed. */
export function subscribeTheme(onChange: () => void) {
  const media = window.matchMedia(DARK);
  const update = () => {
    apply();
    onChange();
  };
  media.addEventListener("change", update);
  window.addEventListener("storage", update);
  window.addEventListener(CHANGED, onChange);
  return () => {
    media.removeEventListener("change", update);
    window.removeEventListener("storage", update);
    window.removeEventListener(CHANGED, onChange);
  };
}
