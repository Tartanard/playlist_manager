"use client";

import { useCallback, useEffect, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { SearchResponse } from "@/types/playlist";

type State = { key: string; results: SearchResponse | null; error: PlaylistsError | null };

const DEBOUNCE_MS = 300;

/** Search in the cached playlists and tracks, debounced. `version` changes when the cache does. */
export function useSearch(query: string, version: string) {
  const q = query.trim();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ key: "", results: null, error: null });
  const key = q ? `${q}\n${version}\n${attempt}` : "";

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/playlists/search?${new URLSearchParams({ q })}`, { signal: controller.signal });
        const body = await res.json().catch(() => ({}));
        setState(
          res.ok
            ? { key, results: body as SearchResponse, error: null }
            : { key, results: null, error: errorFor(res.status, body, "The search failed. Please try again.") },
        );
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState({ key, results: null, error: networkError });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, q]);

  const current = key !== "" && state.key === key;
  return {
    results: current ? state.results : null,
    error: current ? state.error : null,
    loading: key !== "" && !current,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
