import type { ReactNode } from "react";

const tones = {
  neutral: "bg-foreground/10 text-foreground",
  soundcloud: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
  warning: "bg-amber-500/15 text-amber-800 dark:text-amber-400",
};

export function Badge({ tone = "neutral", title, children }: { tone?: keyof typeof tones; title?: string; children: ReactNode }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${tones[tone]}`} title={title}>
      {children}
    </span>
  );
}
