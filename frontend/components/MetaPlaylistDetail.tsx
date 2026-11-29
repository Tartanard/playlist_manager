"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { TrackListSkeleton } from "@/components/Skeleton";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackItem } from "@/components/TrackItem";
import { useApiData } from "@/hooks/useApiData";
import { displayTrack, trackKey } from "@/lib/metaTracks";
import type { MetaPlaylistResponse } from "@/types/playlist";

/** while the backend is still reading SoundCloud tracks */
const POLL_MS = 2000;

export function MetaPlaylistDetail({ id }: { id: string }) {
  const router = useRouter();
  const { status } = useSession();
  const { data, error, retry } = useApiData<MetaPlaylistResponse>(
    `/api/meta-playlists/${encodeURIComponent(id)}`,
    status === "authenticated",
    "Could not load this set.",
  );

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);

  // each answer is a new object, which schedules the next poll
  useEffect(() => {
    if (!data?.soundcloudLoading) return;
    const timer = setTimeout(retry, POLL_MS);
    return () => clearTimeout(timer);
  }, [data, retry]);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link href="/dashboard" className="text-sm text-muted hover:underline">
        ← Library
      </Link>

      {error && <ErrorBanner error={error} onRetry={retry} />}

      {!data ? (
        !error && <TrackListSkeleton />
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-3">
              <h1 className="min-w-0 text-3xl font-semibold tracking-tight break-words">{data.playlist.name}</h1>
              <Link
                href={`/meta/${data.playlist.id}/edit`}
                className="shrink-0 rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:bg-foreground/10"
              >
                Edit
              </Link>
            </div>
            <p className="text-sm text-muted">Set · {trackLabel(data.playlist.trackCount)}</p>
            {data.playlist.description && <p className="text-sm whitespace-pre-line">{data.playlist.description}</p>}
          </header>
          {data.soundcloudLoading && (
            <p className="text-sm text-muted" role="status">
              Reading SoundCloud tracks…
            </p>
          )}
          {data.tracks.length === 0 ? (
            <p className="text-sm text-muted">This set has no track yet.</p>
          ) : (
            <ol>
              {data.tracks.map((track, i) => (
                <li key={trackKey(track)}>
                  <TrackItem number={i + 1} showPlatform track={displayTrack(track, data.soundcloudLoading)} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </main>
  );
}
