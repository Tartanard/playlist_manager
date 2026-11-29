"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { PlaylistsResponse } from "@/types/playlist";

/**
 * Spotify playlists of the logged-in user, through the BFF.
 * The backend serves its cache; refresh() forces a re-sync with Spotify.
 */
export function useSpotifyPlaylists(enabled: boolean) {
  const [data, setData] = useState<PlaylistsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);

  const load = useCallback(async (refresh: boolean, signal?: AbortSignal) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/playlists/spotify${refresh ? "?refresh=true" : ""}`, { signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(errorFor(res.status, body, "Could not load your Spotify playlists. Please try again."));
        return;
      }
      setData(body as PlaylistsResponse);
      if (refresh) toast.success("Spotify playlists refreshed");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(networkError);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    queueMicrotask(() => load(false, controller.signal));
    return () => controller.abort();
  }, [enabled, load]);

  const refresh = useCallback(() => load(true), [load]);
  const retry = useCallback(() => load(false), [load]);

  return { data, loading, refreshing, error, refresh, retry };
}
