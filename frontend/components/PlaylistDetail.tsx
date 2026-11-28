"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackList } from "@/components/TrackList";
import { usePlaylist } from "@/hooks/usePlaylist";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { fold } from "@/lib/text";

export function PlaylistDetail({ id }: { id: string }) {
  const router = useRouter();
  const { status } = useSession();
  const { login, busy: loginBusy } = useSpotifyAuth();
  const { data, busy, error, refresh, retry } = usePlaylist(id, status === "authenticated");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);

  const playlist = data?.playlist;
  const tracks = data?.tracks ?? [];
  const terms = fold(filter).split(/\s+/).filter(Boolean);
  const shown = terms.length
    ? tracks.filter((t) => {
        const text = fold(`${t.title} ${t.artist}`);
        return terms.every((term) => text.includes(term));
      })
    : tracks;
  const notAccessible = playlist?.accessible === false;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link href="/dashboard" className="text-sm text-foreground/60 hover:underline">
        ← All playlists
      </Link>

      {error && <ErrorBanner error={error} onRetry={retry} onReconnect={login} reconnectDisabled={loginBusy} />}

      {!playlist ? (
        !error && (
          <p className="text-sm text-foreground/60" role="status">
            Loading playlist…
          </p>
        )
      ) : (
        <>
          <header className="flex flex-wrap items-end gap-4">
            {playlist.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={playlist.imageUrl} alt="" className="h-32 w-32 rounded-lg object-cover" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h1 className="text-3xl font-semibold tracking-tight break-words">{playlist.name}</h1>
              <p className="text-sm text-foreground/60">
                {trackLabel(playlist.trackCount)}
                {playlist.ownerName ? ` · by ${playlist.ownerName}` : ""}
              </p>
              {playlist.externalUrl && (
                <a href={playlist.externalUrl} target="_blank" rel="noreferrer" className="text-sm underline">
                  Open in Spotify
                </a>
              )}
            </div>
            {!notAccessible && (
              <Button variant="outline" onClick={refresh} disabled={busy}>
                {busy ? "Refreshing…" : "Refresh"}
              </Button>
            )}
          </header>

          {notAccessible ? (
            <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-6">
              <h2 className="font-medium">Tracks not accessible</h2>
              <p className="text-sm text-foreground/70">
                Spotify only lets this app read the tracks of playlists you own or collaborate on. You can still open
                this one in Spotify.
              </p>
            </section>
          ) : tracks.length === 0 ? (
            <p className="text-sm text-foreground/60">This playlist has no track to show.</p>
          ) : (
            <section className="flex flex-col gap-3">
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter by title or artist…"
                aria-label="Filter tracks by title or artist"
                className="h-10 rounded-lg border border-foreground/20 bg-background px-3 text-sm"
              />
              <p className="text-sm text-foreground/60" role="status">
                {terms.length
                  ? `${shown.length} of ${trackLabel(tracks.length)}`
                  : tracks.length < playlist.trackCount
                    ? `${tracks.length} of ${playlist.trackCount} listed (duplicates, podcast episodes and local files are left out)`
                    : ""}
              </p>
              {shown.length > 0 && <TrackList tracks={shown} />}
            </section>
          )}
        </>
      )}
    </main>
  );
}
