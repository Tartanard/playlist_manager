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
  itemIndex: number | null;
  itemCount: number | null;
  /** file names, in the download folder */
  files: string[];
  /** a "done" job may have one: some items of the playlist failed */
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface DownloadsResponse {
  /** false: DOWNLOAD_DIR is not set on the backend */
  enabled: boolean;
  directory: string | null;
  /** newest first */
  jobs: DownloadJob[];
}

export interface DownloadRequest {
  url: string;
  format: DownloadFormat;
  playlist?: boolean;
}
