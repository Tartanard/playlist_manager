"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { DownloadFormat } from "@/types/download";
import type { YoutubeRun } from "@/types/playlist";

const POLL_MS = 1000;
const RETRY_MS = 3000;

/**
 * "Download from YouTube" of one set. The run is read every second while it is running, or while a
 * refresh has queued one; each answer schedules the next read. A failed read keeps the run already shown.
 */
export function useYoutubeRun(setId: string, enabled: boolean) {
  const [run, setRun] = useState<YoutubeRun | null>(null);
  /** a refresh will start a run (after the run of another set) */
  const [queued, setQueued] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);
  const [busy, setBusy] = useState(false);
  /** number of reads that answered */
  const [answers, setAnswers] = useState(0);
  const reading = useRef<AbortController | null>(null);
  const url = `/api/meta-playlists/${encodeURIComponent(setId)}/youtube`;

  const load = useCallback(async () => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    let failed = false;
    try {
      const res = await fetch(url, { signal: controller.signal });
      const body = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (res.ok) {
        const answer = body as { run: YoutubeRun | null; queued?: boolean };
        setRun(answer.run);
        setQueued(Boolean(answer.queued));
      } else failed = true;
    } catch {
      if (controller.signal.aborted) return;
      failed = true;
    }
    setError(failed ? { code: "unknown", message: "Could not read the progress. Trying again…" } : null);
    setAnswers((n) => n + 1);
  }, [url]);

  useEffect(() => {
    if (!enabled) return;
    let left = false;
    queueMicrotask(() => {
      if (!left) load();
    });
    return () => {
      left = true;
      reading.current?.abort();
    };
  }, [enabled, load]);

  const running = run?.status === "running" || queued;
  const failing = error !== null;
  useEffect(() => {
    if (!enabled || !running) return;
    const timer = setTimeout(load, failing ? RETRY_MS : POLL_MS);
    return () => clearTimeout(timer);
  }, [enabled, running, failing, answers, load]);

  async function send(init: RequestInit, fallback: string) {
    setBusy(true);
    setError(null);
    reading.current?.abort();
    try {
      const res = await fetch(url, init);
      const body = await res.json().catch(() => ({}));
      if (res.ok) setRun((body as { run: YoutubeRun }).run);
      else setError(errorFor(res.status, body, fallback));
    } catch {
      setError(networkError);
    }
    setBusy(false);
    setAnswers((n) => n + 1);
  }

  const start = (format: DownloadFormat) =>
    send(
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ format }) },
      "Could not start the YouTube download.",
    );

  const cancel = () => send({ method: "DELETE" }, "Could not cancel the YouTube download.");

  return { run, queued, error, busy, start, cancel, reload: load };
}
