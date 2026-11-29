import { Suspense } from "react";
import { MetaPlaylistEditor } from "@/components/MetaPlaylistEditor";

type Props = { params: Promise<{ id: string }> };

/** The id is only known at request time: with Cache Components it must be read inside Suspense. */
export default function EditMetaPlaylistPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="p-10 text-sm text-foreground/60">Loading playlist…</p>}>
      {params.then(({ id }) => (
        <MetaPlaylistEditor key={id} id={id} />
      ))}
    </Suspense>
  );
}
