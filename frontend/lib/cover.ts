import type { CSSProperties } from "react";

/** Same text, same number: the cover of a playlist without picture never changes. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Gradient standing for the cover of a playlist or track that has no picture, drawn from its name. */
export function coverStyle(seed: string): CSSProperties {
  const h = hash(seed);
  const hue = h % 360;
  const shift = 40 + ((h >>> 9) % 60);
  return {
    backgroundImage:
      `linear-gradient(135deg, hsl(${hue} 62% 42%), hsl(${(hue + shift) % 360} 66% 24%))`,
  };
}
