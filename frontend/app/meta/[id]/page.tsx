import { Suspense } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { MetaPlaylistDetail } from "@/components/MetaPlaylistDetail";

type Props = { params: Promise<{ id: string }> };

/** The id is only known at request time: with Cache Components it must be read inside Suspense. */
export default function MetaPlaylistPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ id }) => (
        <MetaPlaylistDetail key={id} id={id} />
      ))}
    </Suspense>
  );
}
