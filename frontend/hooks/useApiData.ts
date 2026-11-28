"use client";

import { useCallback, useEffect, useState } from "react";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";

/** One GET on the BFF. retry() reads it again. */
export function useApiData<T>(url: string, enabled: boolean, fallback: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<PlaylistsError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const res = await fetch(url, { signal });
        const body = await res.json().catch(() => ({}));
        if (res.ok) setData(body as T);
        else setError(errorFor(res.status, body, fallback));
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(networkError);
      }
    },
    [url, fallback],
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    queueMicrotask(() => load(controller.signal));
    return () => controller.abort();
  }, [enabled, load]);

  const retry = useCallback(() => load(), [load]);

  return { data, error, retry };
}
