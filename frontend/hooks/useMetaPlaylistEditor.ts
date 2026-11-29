"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { trackKey, type MetaTrack } from "@/lib/metaTracks";
import type { MetaPlaylistResponse, Playlist, Track } from "@/types/playlist";

/** while the backend is still reading SoundCloud tracks */
const POLL_MS = 2000;

export type SourceResult = { added: number; duplicates: number };

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const withTracks = (data: MetaPlaylistResponse, tracks: MetaTrack[]): MetaPlaylistResponse => ({
  ...data,
  playlist: { ...data.playlist, trackCount: tracks.length },
  tracks: tracks.map((t, position) => ({ ...t, position })),
});

/**
 * One meta playlist and the ways to change it. A change is shown at once, and undone if the
 * server refuses it. One change at a time (`busy`).
 */
export function useMetaPlaylistEditor(id: string, enabled: boolean) {
  const [data, setData] = useState<MetaPlaylistResponse | null>(null);
  const [loadError, setLoadError] = useState<PlaylistsError | null>(null);
  const [actionError, setActionError] = useState<PlaylistsError | null>(null);
  const [busy, setBusy] = useState(false);
  const changing = useRef(false);
  const latest = useRef(0); // an answer older than the latest read or change is ignored
  const url = `/api/meta-playlists/${encodeURIComponent(id)}`;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const read = ++latest.current;
      setLoadError(null);
      try {
        const res = await fetch(url, { signal });
        const body = await res.json().catch(() => ({}));
        if (read !== latest.current) return;
        if (res.ok) setData(body as MetaPlaylistResponse);
        else setLoadError(errorFor(res.status, body, "Could not load this meta playlist."));
      } catch (e) {
        if ((e as Error).name !== "AbortError") setLoadError(networkError);
      }
    },
    [url],
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    queueMicrotask(() => load(controller.signal));
    return () => controller.abort();
  }, [enabled, load]);

  // each answer is a new object, which schedules the next poll
  useEffect(() => {
    if (!data?.soundcloudLoading || busy) return;
    const timer = setTimeout(() => load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [data, busy, load]);

  /** @returns true if the server accepted the change */
  async function change(
    path: string,
    init: RequestInit,
    fallback: string,
    optimistic?: (current: MetaPlaylistResponse) => MetaPlaylistResponse,
    reload = true,
    onAccepted?: (body: unknown) => void,
  ) {
    if (!data || changing.current) return false;
    changing.current = true;
    latest.current += 1;
    setBusy(true);
    setActionError(null);
    const before = data;
    if (optimistic) setData(optimistic(before));
    let accepted = false;
    try {
      const res = await fetch(`${url}${path}`, init);
      if (res.ok) {
        accepted = true;
        onAccepted?.(await res.json().catch(() => null));
      } else setActionError(errorFor(res.status, await res.json().catch(() => ({})), fallback));
    } catch {
      setActionError(networkError);
    }
    if (!accepted) setData(before);
    else if (reload) await load();
    changing.current = false;
    setBusy(false);
    return accepted;
  }

  const rename = (name: string, description: string) =>
    change("", json("PUT", { name, description }), "Could not save the changes.", (current) => ({
      ...current,
      playlist: { ...current.playlist, name: name.trim(), description: description.trim() || null },
    }));

  const add = (track: Track) =>
    change(
      "/tracks",
      json("POST", { tracks: [{ platform: track.platform, id: track.id }] }),
      "Could not add this track.",
      (current) => withTracks(current, [...current.tracks, { ...track, position: 0, available: true }]),
    );

  /** Copy the tracks of a playlist at the end. @returns what was added, null if refused */
  const addPlaylist = async ({ platform, id }: Playlist) => {
    let result: SourceResult | null = null;
    await change(
      "/sources",
      json("POST", { sources: [{ platform, id }] }),
      "Could not add this playlist.",
      undefined,
      true,
      (body) => {
        result = body as SourceResult | null;
      },
    );
    return result as SourceResult | null;
  };

  const remove = (track: MetaTrack) =>
    change(
      `/tracks/${track.platform}/${encodeURIComponent(track.id)}`,
      { method: "DELETE" },
      "Could not remove this track.",
      (current) => withTracks(current, current.tracks.filter((t) => trackKey(t) !== trackKey(track))),
    );

  /** @param tracks the new order, in which `track` is at `position` */
  const move = (track: MetaTrack, position: number, tracks: MetaTrack[]) =>
    change(
      "/reorder",
      json("PUT", { platform: track.platform, id: track.id, position }),
      "Could not save the new order.",
      (current) => withTracks(current, tracks),
    );

  const destroy = () => change("", { method: "DELETE" }, "Could not delete this meta playlist.", undefined, false);

  const retry = () => {
    setActionError(null);
    return load();
  };

  return { data, error: actionError ?? loadError, busy, rename, add, addPlaylist, remove, move, destroy, retry };
}
