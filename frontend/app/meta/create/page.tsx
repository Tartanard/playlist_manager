"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackItem } from "@/components/TrackItem";
import { useSearch } from "@/hooks/useSearch";
import { useSoundCloudPlaylists } from "@/hooks/useSoundCloudPlaylists";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { platformNames } from "@/lib/platforms";
import type { Track } from "@/types/playlist";

/** the backend refuses more in one request */
const MAX_TRACKS = 500;

const field = "rounded-lg border border-foreground/20 bg-background px-3 text-sm";
const keyOf = (t: Track) => `${t.platform}:${t.id}`;

export default function CreateMetaPlaylistPage() {
  const router = useRouter();
  const { status } = useSession();
  const { login, busy: loginBusy } = useSpotifyAuth();
  const authenticated = status === "authenticated";

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<Track[]>([]);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("all");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);

  // also makes the backend read SoundCloud, and runs the search again when tracks arrive
  const soundcloud = useSoundCloudPlaylists(authenticated);
  const version = (soundcloud.data?.playlists ?? []).map((p) => `${p.id}@${p.lastSyncedAt}`).join();
  const search = useSearch(query, platform, version);
  const results = search.results?.tracks ?? [];
  const pickedKeys = new Set(picked.map(keyOf));
  const full = picked.length >= MAX_TRACKS;

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/meta-playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, tracks: picked.map(({ platform, id }) => ({ platform, id })) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        // Next.js keeps the page state across navigations: the next visit must start empty
        setName("");
        setDescription("");
        setPicked([]);
        setQuery("");
        router.push(`/meta/${body.playlist.id}`);
      } else {
        setError(errorFor(res.status, body, "Could not save this meta playlist."));
      }
    } catch {
      setError(networkError);
    }
    setSaving(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link href="/dashboard" className="text-sm text-foreground/60 hover:underline">
        ← All playlists
      </Link>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Create meta playlist</h1>
        <Button type="submit" form="meta-details" disabled={!authenticated || saving || !name.trim()}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </header>

      {error && <ErrorBanner error={error} onRetry={() => save()} onReconnect={login} reconnectDisabled={loginBusy} />}

      <form id="meta-details" onSubmit={save} className="flex flex-col gap-3">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          required
          placeholder="Name"
          aria-label="Name"
          className={`${field} h-10`}
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
          rows={2}
          placeholder="Description (optional)"
          aria-label="Description"
          className={`${field} py-2`}
        />
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Add tracks</h2>
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
            placeholder="Search your tracks by title or artist…"
            aria-label="Search tracks by title or artist"
            className={`${field} h-10 min-w-56 flex-1`}
          />
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            aria-label="Platform"
            className={`${field} h-10`}
          >
            <option value="all">All platforms</option>
            <option value="spotify">{platformNames.spotify}</option>
            <option value="soundcloud">{platformNames.soundcloud}</option>
          </select>
        </div>

        {soundcloud.data?.loading && (
          <p className="text-sm text-foreground/60" role="status">
            Reading SoundCloud tracks… The search finds them once loaded.
          </p>
        )}
        {search.error && <ErrorBanner error={search.error} onRetry={search.retry} />}
        {query.trim() !== "" && (
          <p className="text-sm text-foreground/60" role="status">
            {search.loading
              ? "Searching…"
              : search.results
                ? results.length === 0
                  ? `No track matches “${query.trim()}”.`
                  : search.results.totalTracks > results.length
                    ? `Showing ${results.length} of ${search.results.totalTracks}. Add a word to narrow the search.`
                    : trackLabel(results.length)
                : ""}
          </p>
        )}
        {results.length > 0 && (
          <ul className="max-h-96 overflow-y-auto">
            {results.map((track) => {
              const added = pickedKeys.has(keyOf(track));
              return (
                <li key={keyOf(track)}>
                  <TrackItem track={track} showPlatform>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPicked((list) => [...list, track])}
                      disabled={added || full}
                      aria-label={added ? `${track.title} added` : `Add ${track.title} to the meta playlist`}
                    >
                      {added ? "Added" : "Add"}
                    </Button>
                  </TrackItem>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Your meta playlist · {trackLabel(picked.length)}</h2>
        {full && <p className="text-sm text-foreground/60">At most {MAX_TRACKS} tracks can be saved at once.</p>}
        {picked.length === 0 ? (
          <p className="text-sm text-foreground/60">Search above and add tracks. They keep the order you add them in.</p>
        ) : (
          <ol>
            {picked.map((track, i) => (
              <li key={keyOf(track)}>
                <TrackItem track={track} number={i + 1} showPlatform>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPicked((list) => list.filter((t) => keyOf(t) !== keyOf(track)))}
                    aria-label={`Remove ${track.title}`}
                  >
                    ×
                  </Button>
                </TrackItem>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
