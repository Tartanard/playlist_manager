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

/** "local": an audio file of the download folder, only in sets */
export type TrackPlatform = Playlist["platform"] | "local";

export interface Track {
  id: string;
  platform: TrackPlatform;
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
  /**
   * available false: the content cannot be read any more, only the reference is left.
   * A downloaded file (platform "local", id: SHA-256 of its content) has its file name, the last
   * known one when it is not found; externalUrl is then the YouTube video it came from, if any.
   */
  tracks: (Omit<Track, "title" | "artist"> & {
    title: string | null;
    artist: string | null;
    fileName?: string | null;
    /** a platform track: its audio downloaded from YouTube, null if none */
    download?: TrackDownload | null;
    position: number;
    available: boolean;
  })[];
  soundcloudLoading: boolean;
}

export interface TrackDownload {
  fileName: string;
  /** false: the file is no longer in the download folder */
  available: boolean;
  youtubeUrl: string | null;
}

export interface YoutubeVideo {
  id?: string;
  title?: string;
  channel?: string | null;
  durationSec?: number | null;
  url: string;
}

export type YoutubeItemStatus =
  | "waiting"
  | "searching"
  | "downloading"
  | "done"
  | "already"
  | "skipped"
  | "failed"
  | "cancelled";

/** "Download from YouTube" of a set: one item per Spotify or SoundCloud track */
export interface YoutubeRun {
  setId: string;
  setName: string;
  format: "m4a" | "mp3";
  status: "running" | "done" | "cancelled";
  /** why the run stopped early (yt-dlp missing...) */
  error: string | null;
  counts: { total: number; done: number; already: number; skipped: number; failed: number; waiting: number };
  items: {
    platform: TrackPlatform;
    id: string;
    title: string | null;
    artist: string | null;
    status: YoutubeItemStatus;
    /** the video taken */
    video: YoutubeVideo | null;
    /** skipped: the nearest result by length, to check by hand */
    closest: YoutubeVideo | null;
    fileName: string | null;
    reason: string | null;
    /** while downloading, 0 to 100 */
    progress?: number;
  }[];
  startedAt: string;
  finishedAt: string | null;
}

export interface ApiError {
  error?: string;
  code?: string;
  retryAfter?: number;
}
