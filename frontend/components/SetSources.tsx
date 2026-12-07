"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { panel } from "@/components/ui/styles";
import { formatDate } from "@/lib/dates";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { platformNames, playlistHref } from "@/lib/platforms";
import type { MetaPlaylist, SetSource } from "@/types/playlist";

type Props = {
  playlist: MetaPlaylist;
  sources: SetSource[];
  /** read the set again after a change */
  onChanged: () => void;
};

/** The playlists a set was made from, and the switch that makes it follow them. */
export function SetSources({ playlist, sources, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // shown at once, until the set read again says the same (or the change is refused)
  const [wanted, setWanted] = useState<boolean | null>(null);
  const following = wanted ?? playlist.followSources;
  const base = `/api/meta-playlists/${encodeURIComponent(playlist.id)}`;

  async function send(url: string, init: RequestInit, fallback: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(url, init);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(errorFor(res.status, body, fallback));
        return null;
      }
      onChanged();
      return body as { added?: number };
    } catch {
      setError(networkError);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function toggle(followSources: boolean) {
    setWanted(followSources);
    const body = await send(
      base,
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ followSources }) },
      "Could not change the setting.",
    );
    if (!body) setWanted(null);
    if (body && followSources && body.added) {
      setNotice(`${body.added} new ${body.added === 1 ? "track" : "tracks"} added from the sources.`);
    }
  }

  function remove(source: SetSource) {
    const path = [source.platform, source.id].map(encodeURIComponent).join("/");
    return send(`${base}/sources/${path}`, { method: "DELETE" }, "Could not remove this source.");
  }

  const lastUpdate = formatDate(playlist.sourcesSyncedAt);

  return (
    <section className={`${panel} flex flex-col gap-3`} aria-labelledby="set-sources">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="set-sources" className="font-medium">
          Source playlists
        </h2>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            role="switch"
            checked={following}
            disabled={busy}
            onChange={(e) => toggle(e.target.checked)}
            aria-describedby="follow-hint"
            className="accent-accent"
          />
          Follow the source playlists
        </label>
      </div>
      <p id="follow-hint" className="text-sm text-muted">
        {following
          ? "New tracks of these playlists are added at the end of the set at each sync. Tracks removed from them stay here, marked; a track you remove from the set never comes back."
          : "The set does not change when these playlists do."}
        {following && lastUpdate && <> Last update: {lastUpdate}.</>}
      </p>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error.message}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}

      {sources.length === 0 ? (
        <p className="text-sm text-muted">
          {following ? "Nothing to follow: this set has no known source playlist. " : "No source playlist is known. "}
          Sets made before the automatic sync do not remember theirs: use “Add a playlist” in{" "}
          <Link href={`/meta/${playlist.id}/edit`} className="underline">
            Edit
          </Link>{" "}
          with the same playlists (the tracks already in the set are not added twice).
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {sources.map((source) => (
            <li key={`${source.platform}:${source.id}`} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <Badge tone={source.platform === "soundcloud" ? "soundcloud" : "neutral"}>{platformNames[source.platform]}</Badge>
                {source.name ? (
                  <Link href={playlistHref(source.platform, source.id)} className="truncate hover:underline">
                    {source.name}
                  </Link>
                ) : (
                  <span className="truncate text-muted">Playlist not in your library ({source.id})</span>
                )}
                {!source.available && source.name && (
                  <Badge tone="warning" title="Its tracks cannot be read now: it is skipped until they can.">
                    Not readable
                  </Badge>
                )}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => remove(source)}
                aria-label={`Stop using ${source.name ?? source.id} as a source`}
                title="Its tracks stay in the set"
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
