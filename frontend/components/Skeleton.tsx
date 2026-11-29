/** Grey placeholders shown while a page loads. The label is what screen readers say. */
export function TrackListSkeleton({ label = "Loading playlist…", rows = 8 }: { label?: string; rows?: number }) {
  return (
    <div className="flex flex-col gap-4" role="status">
      <span className="sr-only">{label}</span>
      <div className="flex animate-pulse flex-col gap-2" aria-hidden="true">
        <div className="h-8 w-1/2 rounded bg-foreground/10" />
        <div className="h-4 w-1/4 rounded bg-foreground/10" />
      </div>
      <div className="animate-pulse" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex h-14 items-center gap-3 border-b border-foreground/10 px-2">
            <div className="h-10 w-10 shrink-0 rounded bg-foreground/10" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-3 w-2/3 rounded bg-foreground/10" />
              <div className="h-3 w-1/3 rounded bg-foreground/10" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A whole page that is not ready yet. */
export function PageSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <TrackListSkeleton />
    </main>
  );
}
