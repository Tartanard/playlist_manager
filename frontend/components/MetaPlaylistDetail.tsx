"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackItem } from "@/components/TrackItem";
import { useApiData } from "@/hooks/useApiData";
import type { MetaPlaylistResponse } from "@/types/playlist";

/** while the backend is still reading SoundCloud tracks */
const POLL_MS = 2000;

export function MetaPlaylistDetail({ id }: { id: string }) {
  const router = useRouter();
  const { status } = useSession();
  const { data, error, retry } = useApiData<MetaPlaylistResponse>(
    `/api/meta-playlists/${encodeURIComponent(id)}`,
    status === "authenticated",
    "Could not load this meta playlist.",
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
      <Link href="/dashboard" className="text-sm text-foreground/60 hover:underline">
        ← All playlists
      </Link>

      {error && <ErrorBanner error={error} onRetry={retry} />}

      {!data ? (
        !error && (
          <p className="text-sm text-foreground/60" role="status">
            Loading playlist…
          </p>
        )
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <h1 className="text-3xl font-semibold tracking-tight break-words">{data.playlist.name}</h1>
            <p className="text-sm text-foreground/60">Meta playlist · {trackLabel(data.playlist.trackCount)}</p>
            {data.playlist.description && <p className="text-sm whitespace-pre-line">{data.playlist.description}</p>}
          </header>
          {data.soundcloudLoading && (
            <p className="text-sm text-foreground/60" role="status">
              Reading SoundCloud tracks…
            </p>
          )}
          {data.tracks.length === 0 ? (
            <p className="text-sm text-foreground/60">This meta playlist has no track yet.</p>
          ) : (
            <ol>
              {data.tracks.map((track, i) => (
                <li key={`${track.platform}:${track.id}`}>
                  <TrackItem
                    number={i + 1}
                    showPlatform
                    track={{
                      ...track,
                      title: track.title ?? (data.soundcloudLoading ? "Loading…" : "Unavailable track"),
                      artist: track.artist ?? "",
                    }}
                  />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </main>
  );
}
