/** Mark of the application: four bars of an equaliser on a gradient tile. Decorative: the name goes next to it. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-400 to-fuchsia-600 shadow-sm shadow-violet-900/40"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill="white">
        <rect x="3" y="11" width="3.5" height="9" rx="1.75" />
        <rect x="8.5" y="4" width="3.5" height="16" rx="1.75" />
        <rect x="14" y="8" width="3.5" height="12" rx="1.75" />
        <rect x="19.5" y="13" width="3" height="7" rx="1.5" />
      </svg>
    </span>
  );
}
