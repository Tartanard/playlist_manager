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

export interface ApiError {
  error?: string;
  code?: string;
  retryAfter?: number;
}
