"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { Button } from "@/components/ui/Button";
import { TrackListSkeleton } from "@/components/Skeleton";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackItem } from "@/components/TrackItem";
import { SetSources } from "@/components/SetSources";
import { Downloaded, NotFound, SourceRemoved } from "@/components/TrackMarkers";
import { YoutubePanel } from "@/components/YoutubePanel";
import { useApiData } from "@/hooks/useApiData";
import { useSetRefresh } from "@/hooks/useSetRefresh";
import { useYoutubeRun } from "@/hooks/useYoutubeRun";
import { displayTrack, isMissingFile, trackKey } from "@/lib/metaTracks";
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

  const youtube = useYoutubeRun(id, status === "authenticated");
  // each file downloaded by the run, or the set leaving the refresh queue (maybe with nothing left
  // to download, another set having got the same files): read the set again
  const downloaded = youtube.run
    ? `${youtube.run.counts.done}:${youtube.run.status}:${youtube.queued}`
    : youtube.queued
      ? "queued"
      : null;
  const seen = useRef(downloaded);
  useEffect(() => {
    if (seen.current === downloaded) return;
    const first = seen.current === null;
    seen.current = downloaded;
    if (!first) retry();
  }, [downloaded, retry]);

  const refresh = useSetRefresh(id, () => {
    retry();
    youtube.reload();
  });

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
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  onClick={refresh.refresh}
                  disabled={refresh.busy}
                  title="Read the source playlists again, then download the new tracks from YouTube (those not found before are not searched again)"
                >
                  {refresh.busy ? "Refreshing…" : "Refresh"}
                </Button>
                <Link
                  href={`/meta/${data.playlist.id}/edit`}
                  className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:bg-foreground/10"
                >
                  Edit
                </Link>
              </div>
            </div>
            <p className="text-sm text-muted">Set · {trackLabel(data.playlist.trackCount)}</p>
            {data.playlist.description && <p className="text-sm whitespace-pre-line">{data.playlist.description}</p>}
          </header>
          {(refresh.error || refresh.notice) && (
            <p
              role={refresh.error ? "alert" : "status"}
              className={`text-sm ${refresh.error ? "text-red-700 dark:text-red-400" : "text-muted"}`}
            >
              {refresh.error ? refresh.error.message : refresh.notice}
            </p>
          )}
          {data.soundcloudLoading && (
            <p className="text-sm text-muted" role="status">
              Reading SoundCloud tracks…
            </p>
          )}
          <SetSources playlist={data.playlist} sources={data.sources} onChanged={retry} />
          <YoutubePanel
            run={youtube.run}
            error={youtube.error}
            busy={youtube.busy}
            queued={youtube.queued}
            platformTracks={data.tracks.filter((t) => t.platform !== "local").length}
            onStart={youtube.start}
            onCancel={youtube.cancel}
          />
          {data.tracks.length === 0 ? (
            <p className="text-sm text-muted">This set has no track yet.</p>
          ) : (
            <ol>
              {data.tracks.map((track, i) => (
                <li key={trackKey(track)}>
                  <TrackItem number={i + 1} showPlatform track={displayTrack(track, data.soundcloudLoading)}>
                    {isMissingFile(track) && <NotFound />}
                    {track.sourceRemoved && <SourceRemoved />}
                    {track.download && <Downloaded download={track.download} />}
                  </TrackItem>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </main>
  );
}
