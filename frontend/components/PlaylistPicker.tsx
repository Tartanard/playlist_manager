"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { useSoundCloudPlaylists } from "@/hooks/useSoundCloudPlaylists";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";
import { useSpotifyPlaylists } from "@/hooks/useSpotifyPlaylists";
import { trackKey } from "@/lib/metaTracks";
import { platformNames } from "@/lib/platforms";
import { fold } from "@/lib/text";
import type { Playlist } from "@/types/playlist";

type Props = {
  enabled: boolean;
  /** playlists already chosen */
  chosenKeys?: Set<string>;
  /** nothing can be added for now */
  disabled?: boolean;
  onAdd: (playlist: Playlist) => void;
};

/** Number of tracks a playlist would bring (the announced count until its tracks are read) */
export const sourceTrackCount = (p: Playlist) => (p.accessible === null ? p.trackCount : p.storedTrackCount);

/** The user's playlists of every platform, to take all their tracks into a meta playlist. */
export function PlaylistPicker({ enabled, chosenKeys, disabled, onAdd }: Props) {
  const [filter, setFilter] = useState("");
  const spotify = useSpotifyPlaylists(enabled);
  const soundcloud = useSoundCloudPlaylists(enabled);
  const { login, busy: loginBusy } = useSpotifyAuth();

  const playlists = [...(spotify.data?.playlists ?? []), ...(soundcloud.data?.playlists ?? [])];
  const wanted = fold(filter.trim());
  const shown = playlists.filter((p) => fold(p.name).includes(wanted));
  const loading = spotify.loading || soundcloud.data?.loading;

  return (
    <div className="flex flex-col gap-3">
      {spotify.error && (
        <ErrorBanner error={spotify.error} onRetry={spotify.retry} onReconnect={login} reconnectDisabled={loginBusy} />
      )}
      {soundcloud.error && <ErrorBanner error={soundcloud.error} onRetry={soundcloud.retry} />}

      <input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        maxLength={100}
        placeholder="Filter your playlists by name…"
        aria-label="Filter playlists by name"
        className="h-10 rounded-lg border border-foreground/20 bg-background px-3 text-sm"
      />
      {loading && (
        <p className="text-sm text-foreground/60" role="status">
          Loading playlists…
        </p>
      )}
      {!loading && shown.length === 0 && <p className="text-sm text-foreground/60">No playlist to show.</p>}

      {shown.length > 0 && (
        <ul className="max-h-80 overflow-y-auto">
          {shown.map((p) => {
            const chosen = chosenKeys?.has(trackKey(p));
            const closed = p.accessible === false;
            return (
              <li key={trackKey(p)} className="flex items-center gap-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={p.name}>
                    {p.name}
                  </p>
                  <p className="truncate text-xs text-foreground/60">
                    {platformNames[p.platform]} · {closed ? "Tracks not accessible" : trackLabel(sourceTrackCount(p))}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="mr-1 shrink-0"
                  onClick={() => onAdd(p)}
                  disabled={closed || chosen || disabled}
                  aria-label={chosen ? `${p.name} chosen` : `Add the playlist ${p.name}`}
                >
                  {chosen ? "Added" : "Add"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
