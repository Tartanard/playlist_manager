import { Suspense } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { MetaPlaylistEditor } from "@/components/MetaPlaylistEditor";

type Props = { params: Promise<{ id: string }> };

/** The id is only known at request time: with Cache Components it must be read inside Suspense. */
export default function EditMetaPlaylistPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ id }) => (
        <MetaPlaylistEditor key={id} id={id} />
      ))}
    </Suspense>
  );
}
