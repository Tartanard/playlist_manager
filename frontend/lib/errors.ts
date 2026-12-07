import type { ApiError } from "@/types/playlist";

export type PlaylistsError = { code: string; message: string };

export const networkError: PlaylistsError = {
  code: "network",
  message: "Network error. Please check your connection and try again.",
};

/** Turn a failed BFF response into what the user should read. */
export function errorFor(status: number, body: ApiError, fallback: string): PlaylistsError {
  const code = body.code ?? (status === 401 ? "not_connected" : "unknown");
  if (status === 401) {
    return { code: "reauth", message: "Your Spotify connection expired or was revoked. Please reconnect Spotify." };
  }
  if (code === "too_many_requests") return { code, message: "Too many requests. Wait a minute and try again." };
  if (status === 429) {
    const wait = body.retryAfter ? ` Try again in ${Math.ceil(body.retryAfter / 60)} min.` : " Try again in a moment.";
    return {
      code,
      message: (code === "quota_exceeded" ? "The Spotify API quota is exhausted." : "Spotify is rate limiting us.") + wait,
    };
  }
  // the backend already words these for the user
  if ((code === "invalid_url" || code.startsWith("soundcloud_")) && body.error) return { code, message: body.error };
  if (code === "track_not_found") {
    return { code, message: "A track is no longer in your library. Remove it and try again." };
  }
  if ((code === "source_not_found" || code === "source_not_accessible") && body.error) return { code, message: body.error };
  if (code === "source_not_in_set") return { code, message: "This playlist is no longer a source of the set." };
  if (code === "not_in_playlist") return { code, message: "This track is no longer in the meta playlist." };
  if (code === "invalid_body" && body.error) return { code, message: body.error };
  if (code === "downloads_not_configured") {
    return { code, message: "Downloads are turned off. Set DOWNLOAD_DIR in backend/.env, then restart the backend." };
  }
  if (code === "youtube_run_active") {
    return { code, message: "A YouTube download of a set is already running. Wait for it or cancel it." };
  }
  if (code === "file_not_found") {
    return { code, message: "A file is no longer in the download folder. Reload the page and try again." };
  }
  if (code === "download_not_found") return { code, message: "This download is no longer in the list." };
  if (code === "queue_full") return { code, message: "Too many downloads are waiting. Wait for one to finish or cancel one." };
  if (code === "playlist_not_found") return { code, message: "This playlist was not found in your library." };
  if (code === "backend_unreachable") return { code, message: "The server is unreachable. Is the backend running?" };
  return { code, message: fallback };
}
