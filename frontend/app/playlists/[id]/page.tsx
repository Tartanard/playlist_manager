import { Suspense } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { PlaylistDetail } from "@/components/PlaylistDetail";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ platform?: string | string[] }>;
};

/** The id is only known at request time: with Cache Components it must be read inside Suspense. */
export default function PlaylistPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {Promise.all([params, searchParams]).then(([{ id }, { platform }]) => {
        const source = platform === "soundcloud" ? "soundcloud" : "spotify";
        return <PlaylistDetail key={`${source}:${id}`} id={id} platform={source} />;
      })}
    </Suspense>
  );
}
