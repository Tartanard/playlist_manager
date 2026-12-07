import type { MetaPlaylistResponse, Track } from "@/types/playlist";

export type MetaTrack = MetaPlaylistResponse["tracks"][number];

/** a downloaded file that is no longer in the folder: its row stays, marked */
export const isMissingFile = (track: MetaTrack) => track.platform === "local" && !track.available;

export const trackKey = (t: { platform: string; id: string }) => `${t.platform}:${t.id}`;

/** A track whose content is missing still has a row, with a placeholder title */
export function displayTrack(track: MetaTrack, loading: boolean): Track {
  if (track.platform === "local") {
    // the file name in place of the artist: it says which file plays, or which one is missing
    const name = track.fileName ?? "unknown name";
    return {
      ...track,
      title: track.title ?? "Unknown file",
      artist: track.available ? name : `File not found: ${name}`,
    };
  }
  return {
    ...track,
    title: track.title ?? (loading ? "Loading…" : "Unavailable track"),
    artist: track.artist ?? "",
  };
}
