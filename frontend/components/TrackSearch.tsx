"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { trackLabel } from "@/components/PlaylistCard";
import { TrackItem } from "@/components/TrackItem";
import { useSearch } from "@/hooks/useSearch";
import { useSoundCloudPlaylists } from "@/hooks/useSoundCloudPlaylists";
import { trackKey } from "@/lib/metaTracks";
import { platformNames } from "@/lib/platforms";
import type { Track } from "@/types/playlist";

type Props = {
  enabled: boolean;
  /** tracks already in the meta playlist */
  addedKeys: Set<string>;
  /** nothing can be added for now */
  disabled?: boolean;
  onAdd: (track: Track) => void;
};

const field = "h-10 rounded-lg border border-foreground/20 bg-background px-3 text-sm";

/** Search the user's tracks on every platform and add them to a meta playlist. */
export function TrackSearch({ enabled, addedKeys, disabled, onAdd }: Props) {
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("all");

  // also makes the backend read SoundCloud, and runs the search again when tracks arrive
  const soundcloud = useSoundCloudPlaylists(enabled);
  const version = (soundcloud.data?.playlists ?? []).map((p) => `${p.id}@${p.lastSyncedAt}`).join();
  const search = useSearch(query, platform, version);
  const results = search.results?.tracks ?? [];

  return (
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
          className={`${field} min-w-56 flex-1`}
        />
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform" className={field}>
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
            const added = addedKeys.has(trackKey(track));
            return (
              <li key={trackKey(track)}>
                <TrackItem track={track} showPlatform>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onAdd(track)}
                    disabled={added || disabled}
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
  );
}
