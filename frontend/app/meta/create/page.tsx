"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { PlaylistPicker, sourceTrackCount } from "@/components/PlaylistPicker";
import { TrackItem } from "@/components/TrackItem";
import { TrackSearch } from "@/components/TrackSearch";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { trackKey } from "@/lib/metaTracks";
import { platformNames } from "@/lib/platforms";
import type { Playlist, Track } from "@/types/playlist";

/** the backend refuses more in one request */
const MAX_TRACKS = 500;
const MAX_SOURCES = 20;

const field = "rounded-lg border border-foreground/20 bg-background px-3 text-sm";

export default function CreateMetaPlaylistPage() {
  const router = useRouter();
  const { status } = useSession();
  const { login, busy: loginBusy } = useSpotifyAuth();
  const authenticated = status === "authenticated";

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sources, setSources] = useState<Playlist[]>([]); // the first one is the base
  const [picked, setPicked] = useState<Track[]>([]);
  const [saves, setSaves] = useState(0); // a new search box after each save
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);

  const full = picked.length >= MAX_TRACKS;
  const fromSources = sources.reduce((total, p) => total + sourceTrackCount(p), 0);

  const ref = ({ platform, id }: { platform: string; id: string }) => ({ platform, id });

  /** Move the source at `index` one step up (-1) or down (+1) */
  const moveSource = (index: number, step: -1 | 1) =>
    setSources((list) => {
      const next = [...list];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });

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
        body: JSON.stringify({ name, description, sources: sources.map(ref), tracks: picked.map(ref) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        // Next.js keeps the page state across navigations: the next visit must start empty
        setName("");
        setDescription("");
        setSources([]);
        setPicked([]);
        setSaves((n) => n + 1);
        toast.success("Meta playlist created");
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
        <h2 className="text-xl font-semibold">Start from playlists</h2>
        <p className="text-sm text-foreground/60">
          The first one you add is the base; the others follow in order. Their tracks are copied when you save.
        </p>
        {sources.length > 0 && (
          <ol className="flex flex-col gap-2">
            {sources.map((p, i) => (
              <li key={trackKey(p)} className="flex items-center gap-2 rounded-lg border border-foreground/10 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={p.name}>
                    {i + 1}. {p.name}
                  </p>
                  <p className="truncate text-xs text-foreground/60">
                    {i === 0 ? "Base · " : ""}
                    {platformNames[p.platform]} · {trackLabel(sourceTrackCount(p))}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => moveSource(i, -1)} disabled={i === 0} aria-label={`Move ${p.name} up`}>
                  ↑
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => moveSource(i, 1)}
                  disabled={i === sources.length - 1}
                  aria-label={`Move ${p.name} down`}
                >
                  ↓
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSources((list) => list.filter((s) => trackKey(s) !== trackKey(p)))}
                  aria-label={`Remove the playlist ${p.name}`}
                >
                  ×
                </Button>
              </li>
            ))}
          </ol>
        )}
        <PlaylistPicker
          key={saves}
          enabled={authenticated}
          chosenKeys={new Set(sources.map(trackKey))}
          disabled={sources.length >= MAX_SOURCES}
          onAdd={(playlist) => setSources((list) => [...list, playlist])}
        />
      </section>

      <TrackSearch
        key={`tracks-${saves}`}
        enabled={authenticated}
        addedKeys={new Set(picked.map(trackKey))}
        disabled={full}
        onAdd={(track) => setPicked((list) => [...list, track])}
      />

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">
          Your meta playlist · {sources.length > 0 ? "up to " : ""}
          {trackLabel(fromSources + picked.length)}
        </h2>
        {sources.length > 0 && (
          <p className="text-sm text-foreground/60">
            {trackLabel(fromSources)} from {sources.length} playlist{sources.length === 1 ? "" : "s"}, then the tracks added
            one by one below. Duplicates are removed when you save. To remove a track of a playlist, edit the meta
            playlist after saving.
          </p>
        )}
        {full && <p className="text-sm text-foreground/60">At most {MAX_TRACKS} tracks can be saved at once.</p>}
        {picked.length === 0 ? (
          sources.length === 0 && (
            <p className="text-sm text-foreground/60">Add a playlist or single tracks above.</p>
          )
        ) : (
          <ol>
            {picked.map((track, i) => (
              <li key={trackKey(track)}>
                <TrackItem track={track} number={i + 1} showPlatform>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPicked((list) => list.filter((t) => trackKey(t) !== trackKey(track)))}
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
