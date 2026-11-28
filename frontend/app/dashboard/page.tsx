"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { TrackItem } from "@/components/TrackItem";
import { SoundCloudPanel } from "@/components/SoundCloudPanel";
import { MetaPlaylists } from "@/components/MetaPlaylists";
import { PlaylistCard, PlaylistCardSkeleton } from "@/components/PlaylistCard";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { useSpotifyPlaylists } from "@/hooks/useSpotifyPlaylists";
import { useSoundCloudPlaylists } from "@/hooks/useSoundCloudPlaylists";
import { useSearch } from "@/hooks/useSearch";
import { platformNames } from "@/lib/platforms";
import { sortPlaylists, type PlaylistSort } from "@/lib/sort";

function formatDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const field = "h-10 rounded-lg border border-foreground/20 bg-background px-3 text-sm";

export default function DashboardPage() {
  const router = useRouter();
  const { status } = useSession();
  const { login, busy: loginBusy } = useSpotifyAuth();
  const authenticated = status === "authenticated";
  const { data, loading, refreshing, error, refresh, retry } = useSpotifyPlaylists(authenticated);

  const soundcloud = useSoundCloudPlaylists(authenticated);

  // Not logged in: back to the home page (which has the "Connect Spotify" button)
  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);

  const [query, setQuery] = useState("");
  const [selectedPlatform, setPlatform] = useState("all");
  const [sort, setSort] = useState<PlaylistSort>("name");
  const imported = soundcloud.data?.playlists ?? [];
  // a Refresh or newly read SoundCloud tracks change this, which runs the search again
  const version = [data?.lastSyncedAt, ...imported.map((p) => `${p.id}@${p.lastSyncedAt}`)].join();
  const spotify = data?.playlists ?? [];
  const playlists = [...spotify, ...imported];
  const platforms = [...new Set(playlists.map((p) => p.platform))];
  // the page state survives navigation: the chosen platform may have no playlist left
  const platform = platforms.find((p) => p === selectedPlatform) ?? "all";
  const search = useSearch(query, platform, version);
  const searching = query.trim() !== "";
  // search results are already limited to the platform by the backend
  const onPlatform = (item: { platform: string }) => platform === "all" || item.platform === platform;
  const shown = sortPlaylists(searching ? (search.results?.playlists ?? []) : playlists.filter(onPlatform), sort);
  const tracks = searching ? (search.results?.tracks ?? []) : [];
  const showSkeleton = status === "loading" || (loading && !data && imported.length === 0);
  const loaded = data !== null && soundcloud.data !== null;
  const lastSynced = formatDate(data?.lastSyncedAt ?? null);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link href="/" className="text-sm text-foreground/60 hover:underline">
            ← Playlist Finder
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">Your playlists</h1>
          <p className="text-sm text-foreground/60" aria-live="polite">
            {refreshing
              ? "Syncing with Spotify…"
              : data || imported.length > 0
                ? `${playlists.length} playlist${playlists.length === 1 ? "" : "s"}${lastSynced ? ` · last synced ${lastSynced}` : ""}`
                : " "}
          </p>
        </div>

        <Button variant="outline" onClick={refresh} disabled={!authenticated || loading || refreshing}>
          <span className={refreshing ? "animate-spin" : ""} aria-hidden="true">
            ↻
          </span>
          {refreshing ? "Refreshing…" : "Refresh Spotify"}
        </Button>
      </header>

      {error && <ErrorBanner error={error} onRetry={retry} onReconnect={login} reconnectDisabled={loginBusy} />}

      {soundcloud.error && <ErrorBanner error={soundcloud.error} onRetry={soundcloud.retry} />}

      <SoundCloudPanel soundcloud={soundcloud} disabled={!authenticated} />

      <MetaPlaylists enabled={authenticated} />

      {playlists.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
            placeholder="Search playlists, tracks, artists…"
            aria-label="Search playlists, tracks and artists"
            className={`${field} min-w-56 flex-1`}
          />
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform" className={field}>
            <option value="all">All platforms</option>
            {platforms.map((p) => (
              <option key={p} value={p}>
                {platformNames[p]}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as PlaylistSort)}
            aria-label="Sort playlists"
            className={field}
          >
            <option value="name">Name</option>
            <option value="recent">Recently added to</option>
            <option value="tracks">Number of tracks</option>
          </select>
        </div>
      )}

      {searching && search.error && <ErrorBanner error={search.error} onRetry={search.retry} />}
      {searching && (
        <p className="text-sm text-foreground/60" role="status">
          {search.loading
            ? "Searching…"
            : search.results
              ? shown.length === 0 && tracks.length === 0
                ? `Nothing matches “${query.trim()}”.`
                : `${shown.length} playlist${shown.length === 1 ? "" : "s"} · ${search.results.totalTracks} track${search.results.totalTracks === 1 ? "" : "s"}`
              : ""}
        </p>
      )}

      {showSkeleton ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" aria-label="Loading playlists">
          {Array.from({ length: 10 }, (_, i) => (
            <li key={i}>
              <PlaylistCardSkeleton />
            </li>
          ))}
        </ul>
      ) : loaded && playlists.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-foreground/20 px-6 py-16 text-center">
          <p className="text-lg font-medium">No playlists yet</p>
          <p className="max-w-md text-sm text-foreground/60">
            We did not find any playlist on your Spotify account. Create or follow one in Spotify then click
            Refresh Spotify, or add your SoundCloud profile above.
          </p>
        </section>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((playlist) => (
            <li key={`${playlist.platform}:${playlist.id}`}>
              <PlaylistCard playlist={playlist} />
            </li>
          ))}
        </ul>
      )}

      {tracks.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">Tracks</h2>
          {search.results && search.results.totalTracks > search.results.tracks.length && (
            <p className="text-sm text-foreground/60">
              Showing the first {search.results.tracks.length}. Add a word to narrow the search.
            </p>
          )}
          <ul>
            {tracks.map((track) => (
              <li key={`${track.platform}:${track.id}`}>
                <TrackItem track={track} playlists={track.playlists} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
