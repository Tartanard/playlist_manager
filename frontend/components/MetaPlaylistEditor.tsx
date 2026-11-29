"use client";

import { useEffect, useLayoutEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorBanner } from "@/components/ErrorBanner";
import { TrackListSkeleton } from "@/components/Skeleton";
import { trackLabel } from "@/components/PlaylistCard";
import { PlaylistPicker } from "@/components/PlaylistPicker";
import { SortableTracks } from "@/components/SortableTracks";
import { TrackSearch } from "@/components/TrackSearch";
import { useMetaPlaylistEditor } from "@/hooks/useMetaPlaylistEditor";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { trackKey, type MetaTrack } from "@/lib/metaTracks";
import type { MetaPlaylist, Playlist, Track } from "@/types/playlist";

const field = "rounded-lg border border-foreground/20 bg-background px-3 text-sm";

type FormProps = {
  playlist: MetaPlaylist;
  busy: boolean;
  onSave: (name: string, description: string) => Promise<boolean>;
};

function DetailsForm({ playlist, busy, onSave }: FormProps) {
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description ?? "");
  const changed = name.trim() !== playlist.name || description.trim() !== (playlist.description ?? "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await onSave(name, description)) {
      toast.success("Changes saved");
      setName(name.trim());
      setDescription(description.trim());
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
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
      <Button type="submit" className="self-start" disabled={busy || !changed || !name.trim()}>
        Save name and description
      </Button>
    </form>
  );
}

/** Change a meta playlist. Changes to the tracks are saved at once. */
export function MetaPlaylistEditor({ id }: { id: string }) {
  const router = useRouter();
  const { status } = useSession();
  const { login, busy: loginBusy } = useSpotifyAuth();
  const authenticated = status === "authenticated";
  const { data, error, busy, rename, add, addPlaylist, remove, move, destroy, retry } =
    useMetaPlaylistEditor(id, authenticated);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);

  // Next.js keeps hidden pages: do not come back to an open dialog
  useLayoutEffect(() => () => setConfirming(false), []);

  async function takePlaylist(playlist: Playlist) {
    const result = await addPlaylist(playlist);
    if (result) {
      toast.success(
        `“${playlist.name}”: ${trackLabel(result.added)} added` +
          (result.duplicates ? `, ${result.duplicates} already there and skipped.` : "."),
      );
    }
  }

  async function addTrack(track: Track) {
    if (await add(track)) toast.success(`“${track.title}” added`);
  }

  async function removeTrack(track: MetaTrack) {
    if (await remove(track)) toast.success(`“${track.title ?? "Track"}” removed`);
  }

  async function confirmDelete() {
    const deleted = await destroy();
    setConfirming(false);
    if (!deleted) return;
    toast.success("Meta playlist deleted");
    router.replace("/dashboard");
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link href={`/meta/${encodeURIComponent(id)}`} className="text-sm text-foreground/60 hover:underline">
        ← Back to the playlist
      </Link>

      {error && <ErrorBanner error={error} onRetry={retry} onReconnect={login} reconnectDisabled={loginBusy} />}

      {!data ? (
        !error && <TrackListSkeleton />
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">Edit meta playlist</h1>
            <Button variant="outline" onClick={() => setConfirming(true)} disabled={busy}>
              Delete playlist
            </Button>
          </header>

          <DetailsForm key={data.playlist.id} playlist={data.playlist} busy={busy} onSave={rename} />

          <details className="rounded-lg border border-foreground/10 px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">Add a playlist</summary>
            <div className="flex flex-col gap-2 pt-3">
              <p className="text-sm text-foreground/60">Its tracks are copied at the end of the meta playlist.</p>
              <PlaylistPicker enabled={authenticated} disabled={busy} onAdd={takePlaylist} />
            </div>
          </details>
          <section className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">{trackLabel(data.tracks.length)}</h2>
            <p className="text-sm text-foreground/60" role="status">
              {busy ? "Saving…" : "Drag a track by its handle to move it. Changes to tracks are saved at once."}
            </p>
            {data.soundcloudLoading && (
              <p className="text-sm text-foreground/60" role="status">
                Reading SoundCloud tracks…
              </p>
            )}
            <SortableTracks
              tracks={data.tracks}
              soundcloudLoading={data.soundcloudLoading}
              busy={busy}
              onMove={move}
              onRemove={removeTrack}
            />
          </section>

          <TrackSearch enabled={authenticated} addedKeys={new Set(data.tracks.map(trackKey))} disabled={busy} onAdd={addTrack} />

          <ConfirmDialog
            open={confirming}
            title={`Delete “${data.playlist.name}”?`}
            message="The meta playlist is deleted for good. Your Spotify and SoundCloud playlists are not changed."
            confirmLabel={busy ? "Deleting…" : "Delete"}
            busy={busy}
            onConfirm={confirmDelete}
            onCancel={() => setConfirming(false)}
          />
        </>
      )}
    </main>
  );
}
