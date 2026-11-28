export interface Playlist {
  id: string;
  platform: "spotify" | "youtube" | "soundcloud";
  name: string;
  description: string | null;
  imageUrl: string | null;
  /** number of elements announced by the platform */
  trackCount: number;
  /** tracks actually stored in our cache (duplicates / episodes / local files excluded) */
  storedTrackCount: number;
  ownerName: string | null;
  isOwner: boolean;
  collaborative: boolean;
  /** false: the platform does not let us read the content (Spotify Dev Mode, followed playlists) */
  accessible: boolean | null;
  externalUrl: string | null;
  lastSyncedAt: string | null;
  tracksSyncedAt: string | null;
  /** date the most recent track was added (Spotify gives no playlist creation date) */
  lastAddedAt: string | null;
  /** SoundCloud: added by its own link, which can be removed */
  removable?: boolean;
}

export interface SoundCloudResponse {
  profile: { url: string; name: string | null } | null;
  playlists: Playlist[];
  /** tracks are still being read from SoundCloud */
  loading: boolean;
  lastSyncedAt: string;
  /** why the profile could not be read */
  error: string | null;
}

export interface Track {
  id: string;
  platform: Playlist["platform"];
  title: string;
  artist: string;
  album: string | null;
  durationMs: number | null;
  imageUrl: string | null;
  externalUrl: string | null;
  isrc: string | null;
}

export interface PlaylistTracksResponse {
  playlist: Playlist;
  tracks: (Track & { position: number; addedAt: string | null })[];
}

export interface SearchResponse {
  query: string;
  playlists: Playlist[];
  /** at most 200; totalTracks is the full count */
  tracks: (Track & { playlists: { id: string; name: string }[] })[];
  totalTracks: number;
}

export interface PlaylistsResponse {
  playlists: Playlist[];
  lastSyncedAt: string | null;
  synced: boolean;
}

export interface MetaPlaylist {
  id: string;
  platform: "meta";
  name: string;
  description: string | null;
  trackCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MetaPlaylistResponse {
  playlist: MetaPlaylist;
  /** available false: the content cannot be read any more, only the reference is left */
  tracks: (Omit<Track, "title" | "artist"> & {
    title: string | null;
    artist: string | null;
    position: number;
    available: boolean;
  })[];
  soundcloudLoading: boolean;
}

export interface ApiError {
  error?: string;
  code?: string;
  retryAfter?: number;
}
