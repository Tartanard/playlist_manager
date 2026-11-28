import { Suspense } from "react";
import { PlaylistDetail } from "@/components/PlaylistDetail";

/** The id is only known at request time: with Cache Components it must be read inside Suspense. */
export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-10 text-sm text-foreground/60">Loading playlist…</p>}>
      {params.then(({ id }) => (
        <PlaylistDetail key={id} id={id} />
      ))}
    </Suspense>
  );
}
