"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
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
      if (res.ok) {
        setData(body as SoundCloudResponse);
        return true;
      }
      setError(errorFor(res.status, body, "Could not load your SoundCloud playlists."));
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(networkError);
    }
    return false;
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
          if ((body as Added).kind === "profile") toast.success("SoundCloud profile added");
          return body as Added;
        } catch {
          return { error: networkError };
        }
      }),
    [load, run],
  );

  const refresh = useCallback(
    () =>
      run(async () => {
        if (await load(true)) toast.success("SoundCloud refreshed");
      }),
    [load, run],
  );

  // the profile and what comes from it disappear at once, and come back if the server refuses
  const removeProfile = useCallback(
    () =>
      run(async () => {
        const before = data;
        setData((d) => d && { ...d, profile: null, playlists: d.playlists.filter((p) => p.removable), error: null });
        try {
          const res = await fetch(`${URL}/profile`, { method: "DELETE" });
          if (res.ok) {
            toast.success("SoundCloud profile removed");
            await load();
            return;
          }
          setData(before);
          setError(errorFor(res.status, await res.json().catch(() => ({})), "Could not remove the profile."));
        } catch {
          setData(before);
          setError(networkError);
        }
      }),
    [data, load, run],
  );

  const retry = useCallback(() => load(), [load]);

  return { data, error, busy, add, refresh, removeProfile, retry };
}
