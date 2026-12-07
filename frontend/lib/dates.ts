/** A date and time in the user's locale, e.g. "7 Dec 2026, 20:15" (null stays null) */
export function formatDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
