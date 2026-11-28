"use client";

import { useCallback, useEffect, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { Platform } from "@/lib/platforms";
import type { PlaylistTracksResponse } from "@/types/playlist";

/** One playlist and its tracks, through the BFF. refresh() re-reads the tracks from the platform. */
export function usePlaylist(platform: Platform, id: string, enabled: boolean) {
  const [data, setData] = useState<PlaylistTracksResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);

  const load = useCallback(
    async (refresh: boolean, signal?: AbortSignal) => {
      setBusy(true);
      setError(null);
      try {
        const url = `/api/playlists/${platform}/${encodeURIComponent(id)}/tracks${refresh ? "?refresh=true" : ""}`;
        const res = await fetch(url, { signal });
        const body = await res.json().catch(() => ({}));
        if (res.ok) setData(body as PlaylistTracksResponse);
        else setError(errorFor(res.status, body, "Could not load this playlist. Please try again."));
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(networkError);
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [platform, id],
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    queueMicrotask(() => load(false, controller.signal));
    return () => controller.abort();
  }, [enabled, load]);

  const refresh = useCallback(() => load(true), [load]);
  const retry = useCallback(() => load(false), [load]);

  return { data, busy, error, refresh, retry };
}
