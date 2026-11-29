"use client";

import Link from "next/link";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { useApiData } from "@/hooks/useApiData";
import type { MetaPlaylist } from "@/types/playlist";

/** Dashboard section: the meta-playlists and the way to create one. */
export function MetaPlaylists({ enabled }: { enabled: boolean }) {
  const { data, error, retry } = useApiData<{ playlists: MetaPlaylist[] }>(
    "/api/meta-playlists",
    enabled,
    "Could not load your meta playlists.",
  );

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-foreground/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Meta playlists</h2>
        <Link
          href="/meta/create"
          className="inline-flex h-8 items-center rounded-full border border-foreground/25 px-3 text-sm font-medium hover:bg-foreground/10"
        >
          Create meta playlist
        </Link>
      </div>
      {error && <ErrorBanner error={error} onRetry={retry} />}
      {!data && !error && (
        <div role="status">
          <span className="sr-only">Loading meta playlists…</span>
          <div className="h-4 w-1/3 animate-pulse rounded bg-foreground/10" aria-hidden="true" />
        </div>
      )}
      {data?.playlists.length === 0 && (
        <p className="text-sm text-foreground/60">Combine tracks from Spotify and SoundCloud in one playlist.</p>
      )}
      {data && data.playlists.length > 0 && (
        <ul className="flex flex-col gap-1">
          {data.playlists.map((playlist) => (
            <li key={playlist.id} className="text-sm">
              <span className="mr-2 rounded-full bg-violet-500/15 px-2 py-0.5 text-xs text-violet-700 dark:text-violet-400">
                Meta
              </span>
              <Link href={`/meta/${playlist.id}`} className="font-medium underline">
                {playlist.name}
              </Link>
              <span className="text-foreground/60"> · {trackLabel(playlist.trackCount)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
