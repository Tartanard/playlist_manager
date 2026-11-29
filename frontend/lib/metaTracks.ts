import type { MetaPlaylistResponse, Track } from "@/types/playlist";

export type MetaTrack = MetaPlaylistResponse["tracks"][number];

export const trackKey = (t: { platform: string; id: string }) => `${t.platform}:${t.id}`;

/** A track whose content is missing still has a row, with a placeholder title */
export function displayTrack(track: MetaTrack, loading: boolean): Track {
  return {
    ...track,
    title: track.title ?? (loading ? "Loading…" : "Unavailable track"),
    artist: track.artist ?? "",
  };
}
