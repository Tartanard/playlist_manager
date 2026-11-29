"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { TrackListSkeleton } from "@/components/Skeleton";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackList } from "@/components/TrackList";
import { usePlaylist } from "@/hooks/usePlaylist";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { platformNames, type Platform } from "@/lib/platforms";
import { fold } from "@/lib/text";

export function PlaylistDetail({ id, platform }: { id: string; platform: Platform }) {
  const router = useRouter();
  const { status } = useSession();
  const { login, busy: loginBusy } = useSpotifyAuth();
  const { data, busy, error, refresh, retry } = usePlaylist(platform, id, status === "authenticated");
  const [filter, setFilter] = useState("");
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<PlaylistsError | null>(null);
  const imported = platform === "soundcloud";

  async function remove() {
    if (!window.confirm("Remove this link from Playlist Finder? The playlist stays on SoundCloud.")) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      const res = await fetch(`/api/playlists/soundcloud/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Link removed");
        return router.push("/dashboard");
      }
      const body = await res.json().catch(() => ({}));
      setRemoveError(errorFor(res.status, body, "Could not remove this playlist."));
    } catch {
      setRemoveError(networkError);
    }
    setRemoving(false);
  }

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
      {removeError && <ErrorBanner error={removeError} onRetry={remove} />}

      {!playlist ? (
        !error && <TrackListSkeleton />
      ) : (
        <>
          <header className="flex flex-wrap items-end gap-4">
            {playlist.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={playlist.imageUrl} alt="" className="h-32 w-32 rounded-lg object-cover" />
            )}
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
              <h1 className="text-3xl font-semibold tracking-tight break-words">{playlist.name}</h1>
              <p className="text-sm text-foreground/60">
                {notAccessible && !playlist.trackCount ? platformNames[platform] : trackLabel(playlist.trackCount)}
                {playlist.ownerName ? ` · by ${playlist.ownerName}` : ""}
              </p>
              {playlist.externalUrl && (
                <a href={playlist.externalUrl} target="_blank" rel="noreferrer" className="text-sm underline">
                  Open in {platformNames[platform]}
                </a>
              )}
            </div>
            {(!notAccessible || imported) && (
              <Button variant="outline" onClick={refresh} disabled={busy || removing}>
                {busy ? "Refreshing…" : "Refresh"}
              </Button>
            )}
            {playlist.removable && (
              <Button variant="outline" onClick={remove} disabled={busy || removing}>
                {removing ? "Removing…" : "Remove"}
              </Button>
            )}
          </header>

          {notAccessible && imported && playlist.externalUrl ? (
            // fallback: the official player lists the tracks itself
            <section className="flex flex-col gap-3">
              <p className="text-sm text-foreground/70">
                SoundCloud did not return the track list. You can listen with its player, or try Refresh later.
              </p>
              <iframe
                title={`SoundCloud player: ${playlist.name}`}
                src={`https://w.soundcloud.com/player/?url=${encodeURIComponent(playlist.externalUrl)}`}
                allow="autoplay; encrypted-media"
                className="h-[450px] w-full rounded-lg border-0"
              />
            </section>
          ) : notAccessible ? (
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
                    ? `${tracks.length} of ${playlist.trackCount} listed (${imported ? "unavailable tracks and duplicates" : "duplicates, podcast episodes and local files"} are left out)`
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
