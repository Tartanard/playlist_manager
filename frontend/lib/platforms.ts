import type { Playlist, TrackPlatform } from "@/types/playlist";

export type Platform = Playlist["platform"];

export const platformNames: Record<TrackPlatform, string> = {
  spotify: "Spotify",
  youtube: "YouTube",
  soundcloud: "SoundCloud",
  local: "Local file",
};

/** Detail page of a playlist. Spotify is the default, so its links carry no parameter. */
export function playlistHref(platform: Platform, id: string) {
  const query = platform === "spotify" ? "" : `?platform=${platform}`;
  return `/playlists/${encodeURIComponent(id)}${query}`;
}
