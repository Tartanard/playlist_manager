export type DownloadFormat = "m4a" | "mp3";

export type DownloadStatus = "queued" | "running" | "done" | "error" | "cancelled";

export interface DownloadJob {
  id: string;
  url: string;
  format: DownloadFormat;
  playlist: boolean;
  status: DownloadStatus;
  /** 0 to 100 */
  progress: number;
  title: string | null;
  /** the audio given by YouTube, before any conversion */
  source?: { codec: string; kbps: number } | null;
  itemIndex: number | null;
  itemCount: number | null;
  /** file names, in the download folder */
  files: string[];
  /** a "done" job may have one: some items of the playlist failed */
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

/** an audio file of the download folder */
export interface DownloadedFile {
  name: string;
  /** bytes */
  size: number;
  modifiedAt: string;
}

export interface DownloadsResponse {
  /** false: DOWNLOAD_DIR is not set on the backend */
  enabled: boolean;
  directory: string | null;
  /** cookies of a YouTube account (Premium quality); null: not set */
  youtubeAccount?: "ready" | "missing" | "invalid" | null;
  /** newest first */
  jobs: DownloadJob[];
  /** most recent first; null: the folder cannot be read */
  files: DownloadedFile[] | null;
}

export interface DownloadRequest {
  url: string;
  format: DownloadFormat;
  playlist?: boolean;
}
