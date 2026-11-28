import type { Playlist } from "@/types/playlist";

export type PlaylistSort = "name" | "recent" | "tracks";

const byName = (a: Playlist, b: Playlist) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export function sortPlaylists(playlists: Playlist[], sort: PlaylistSort) {
  // the SoundCloud likes stay first whatever the order
  const pinned = (p: Playlist) => Number(p.platform === "soundcloud" && p.id === "likes");
  return [...playlists].sort((a, b) => {
    if (pinned(a) !== pinned(b)) return pinned(b) - pinned(a);
    if (sort === "tracks") return b.trackCount - a.trackCount || byName(a, b);
    // ISO dates compare as strings; playlists with no known date go last
    if (sort === "recent") return (b.lastAddedAt ?? "").localeCompare(a.lastAddedAt ?? "") || byName(a, b);
    return byName(a, b);
  });
}
