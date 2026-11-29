"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { DownloadJob, DownloadRequest, DownloadsResponse } from "@/types/download";

const URL = "/api/downloads";
const POLL_MS = 1000;
/** slower after a failed read */
const RETRY_MS = 3000;
const LIMITED_MS = 15000;

export const isUnfinished = (job: DownloadJob) => job.status === "queued" || job.status === "running";

/**
 * Download jobs, through the BFF. The list is read every second while a job is queued or running.
 * Only the latest read counts: starting one aborts the one before, and the next poll is scheduled
 * once it has answered. A failed read keeps the list already shown.
 */
export function useDownloads(enabled: boolean) {
  const [data, setData] = useState<DownloadsResponse | null>(null);
  const [error, setError] = useState<PlaylistsError | null>(null);
  const [actionError, setActionError] = useState<PlaylistsError | null>(null);
  /** number of reads that answered: each one schedules the next poll */
  const [answers, setAnswers] = useState(0);
  const reading = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    let next: { data: DownloadsResponse } | { error: PlaylistsError };
    try {
      const res = await fetch(URL, { signal: controller.signal });
      const body = await res.json().catch(() => ({}));
      next = res.ok ? { data: body as DownloadsResponse } : { error: errorFor(res.status, body, "Could not load your downloads.") };
    } catch {
      next = { error: networkError };
    }
    // a newer read started, or the page was left
    if (controller.signal.aborted) return;
    if ("data" in next) {
      setData(next.data);
      setError(null);
    } else {
      setError(next.error);
    }
    setAnswers((n) => n + 1);
  }, []);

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

  const active = data?.jobs.some(isUnfinished) ?? false;
  const failure = error?.code;
  useEffect(() => {
    // "reauth": the session is gone, asking again would not help
    if (!enabled || !active || failure === "reauth") return;
    const delay = !failure ? POLL_MS : failure === "too_many_requests" ? LIMITED_MS : RETRY_MS;
    const timer = setTimeout(load, delay);
    return () => clearTimeout(timer);
  }, [enabled, active, failure, answers, load]);

  /** @returns the error to show next to the form, if the job was refused */
  const add = useCallback(
    async (input: DownloadRequest): Promise<PlaylistsError | undefined> => {
      setActionError(null);
      try {
        const res = await fetch(URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return errorFor(res.status, body, "Could not start the download.");
        // shown (and polled) even if the read that follows fails
        const { job } = body as { job: DownloadJob };
        setData((d) => d && { ...d, jobs: [job, ...d.jobs.filter((j) => j.id !== job.id)] });
        load();
      } catch {
        return networkError;
      }
    },
    [load],
  );

  /** Cancel an unfinished job, remove a finished one. */
  const remove = useCallback(
    async (id: string) => {
      setActionError(null);
      try {
        const res = await fetch(`${URL}/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!res.ok) setActionError(errorFor(res.status, await res.json().catch(() => ({})), "Could not update this download."));
        await load();
      } catch {
        setActionError(networkError);
      }
    },
    [load],
  );

  return { data, error, actionError, add, remove, retry: load };
}
