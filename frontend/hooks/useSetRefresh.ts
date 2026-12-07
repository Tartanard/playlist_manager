"use client";

import { useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { platformNames } from "@/lib/platforms";
import type { SetRefreshResult } from "@/types/playlist";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function summary({ added, marked, failed, download }: SetRefreshResult) {
  const parts = [
    added ? `${plural(added, "new track")} added` : "No new track",
    marked ? `${plural(marked, "track")} no longer in the source` : null,
    failed.length
      ? `not read: ${failed.map((f) => `${platformNames[f.platform]} ${f.id} (${f.error})`).join(", ")}`
      : null,
    download === "queued"
      ? "the missing tracks are downloaded from YouTube"
      : "no download from YouTube: no download folder (DOWNLOAD_DIR)",
  ];
  return `${parts.filter(Boolean).join(" · ")}.`;
}

/**
 * "Refresh" of a set: its source playlists are read again, their new tracks come in if the set
 * follows them, then its tracks with no file are downloaded from YouTube (in the background).
 * onDone reads the set and its YouTube download again.
 */
export function useSetRefresh(setId: string, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/meta-playlists/${encodeURIComponent(setId)}/refresh`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setNotice(summary(body as SetRefreshResult));
      else setError(errorFor(res.status, body, "Could not refresh this set."));
    } catch {
      setError(networkError);
    } finally {
      setBusy(false);
      onDone();
    }
  }

  return { refresh, busy, error, notice };
}
