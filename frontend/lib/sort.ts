import type { Playlist } from "@/types/playlist";

export type PlaylistSort = "name" | "recent" | "tracks";

const byName = (a: Playlist, b: Playlist) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export function sortPlaylists(playlists: Playlist[], sort: PlaylistSort) {
  return [...playlists].sort((a, b) => {
    if (sort === "tracks") return b.trackCount - a.trackCount || byName(a, b);
    // ISO dates compare as strings; playlists with no known date go last
    if (sort === "recent") return (b.lastAddedAt ?? "").localeCompare(a.lastAddedAt ?? "") || byName(a, b);
    return byName(a, b);
  });
}
