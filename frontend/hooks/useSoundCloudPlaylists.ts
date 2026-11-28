"use client";

import { useCallback, useEffect, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { Playlist, SoundCloudResponse } from "@/types/playlist";

const URL = "/api/playlists/soundcloud";
/** while the backend is still reading tracks */
const POLL_MS = 2000;

type Added = { kind?: "profile" | "playlist"; playlist?: Playlist; error?: PlaylistsError };

/**
 * SoundCloud likes and playlists, through the BFF. The backend keeps only the links and reads the
 * content from SoundCloud into memory; refresh() reads it again.
 */
export function useSoundCloudPlaylists(enabled: boolean) {
  const [data, setData] = useState<SoundCloudResponse | null>(null);
  const [error, setError] = useState<PlaylistsError | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (refresh = false, signal?: AbortSignal) => {
    setError(null);
    try {
      const res = await fetch(`${URL}${refresh ? "?refresh=true" : ""}`, { signal });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setData(body as SoundCloudResponse);
      else setError(errorFor(res.status, body, "Could not load your SoundCloud playlists."));
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(networkError);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    queueMicrotask(() => load(false, controller.signal));
    return () => controller.abort();
  }, [enabled, load]);

  // each answer is a new object, which schedules the next poll
  useEffect(() => {
    if (!enabled || !data?.loading) return;
    const timer = setTimeout(() => load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [enabled, data, load]);

  const run = useCallback(async <T,>(action: () => Promise<T>) => {
    setBusy(true);
    try {
      return await action();
    } finally {
      setBusy(false);
    }
  }, []);

  /** @returns what was added, or the error to show next to the form */
  const add = useCallback(
    (url: string) =>
      run(async (): Promise<Added> => {
        try {
          const res = await fetch(URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) return { error: errorFor(res.status, body, "SoundCloud could not be read. Please try again.") };
          await load();
          return body as Added;
        } catch {
          return { error: networkError };
        }
      }),
    [load, run],
  );

  const refresh = useCallback(() => run(() => load(true)), [load, run]);

  const removeProfile = useCallback(
    () =>
      run(async () => {
        try {
          const res = await fetch(`${URL}/profile`, { method: "DELETE" });
          if (res.ok) return await load();
          setError(errorFor(res.status, await res.json().catch(() => ({})), "Could not remove the profile."));
        } catch {
          setError(networkError);
        }
      }),
    [load, run],
  );

  const retry = useCallback(() => load(), [load]);

  return { data, error, busy, add, refresh, removeProfile, retry };
}
