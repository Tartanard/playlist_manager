import type { DownloadFormat } from "@/types/download";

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
  /** new tracks of the source playlists are appended at each sync */
  followSources: boolean;
  /** last comparison with the sources, null if never */
  sourcesSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A playlist a set was made from */
export interface SetSource {
  platform: "spotify" | "soundcloud";
  id: string;
  /** null: not in the library any more (or SoundCloud not read yet) */
  name: string | null;
  /** false: its tracks cannot be read now, it is skipped */
  available: boolean;
  addedAt: string;
}

export interface MetaPlaylistResponse {
  playlist: MetaPlaylist;
  sources: SetSource[];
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
    /** it left the source playlists it came from: kept in the set, marked */
    sourceRemoved?: boolean;
  })[];
  soundcloudLoading: boolean;
}

/** GET /api/sync: the automatic sync of the playlists */
export interface SyncStatus {
  enabled: boolean;
  everyMinutes: number | null;
  nextRunAt: string | null;
  /** a sync of this account is going (timer or "Refresh now") */
  running: boolean;
  /** Spotify access revoked or rejected: the automatic sync waits for a new login */
  spotifyReconnect: boolean;
  /** report of the last automatic run for this account */
  last: {
    at: string;
    /** run by "Refresh now", not by the timer */
    manual?: boolean;
    spotify:
      | { status: "ok"; playlists: number; changed: number; removed: number }
      | { status: "reconnect" }
      | { status: "error"; error: string }
      | null;
    soundcloud:
      | { status: "ok"; playlists: number; failed: number }
      | { status: "waiting"; retryAt: string }
      | { status: "error"; error: string; retryAt: string }
      | null;
    sets: {
      sets: number;
      updated: number;
      added: number;
      marked: number;
      unreadable: { setId: string; setName: string; platform: string; id: string; name: string | null }[];
    };
  } | null;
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
  format: DownloadFormat;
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

/** POST /api/meta-playlists/:id/refresh */
export interface SetRefreshResult {
  playlist: MetaPlaylist;
  /** tracks taken from the sources (the set follows them) */
  added: number;
  /** tracks no longer in their source */
  marked: number;
  /** source playlists that could not be read again */
  failed: Array<{ platform: "spotify" | "soundcloud"; id: string; error: string }>;
  /** queued: the tracks with no file are downloaded from YouTube; off: no DOWNLOAD_DIR */
  download: "queued" | "off";
}
