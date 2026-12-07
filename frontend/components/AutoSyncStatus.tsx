"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { SpotifyIcon } from "@/components/SpotifyIcon";
import { panel } from "@/components/ui/styles";
import { useApiData } from "@/hooks/useApiData";
import { formatDate } from "@/lib/dates";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import { platformNames } from "@/lib/platforms";
import type { SyncStatus } from "@/types/playlist";

type Props = {
  enabled: boolean;
  onReconnect: () => void;
  reconnectDisabled: boolean;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const POLL_MS = 2000;

/** Time left, e.g. "4:05" or "1:04:05" */
export function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The automatic sync of the playlists: is it on, and what its last run did for this account. */
export function AutoSyncStatus({ enabled, onReconnect, reconnectDisabled }: Props) {
  const { data, error, retry } = useApiData<SyncStatus>("/api/sync", enabled, "Could not read the automatic sync.");
  const [now, setNow] = useState(0); // read in an effect: not during the prerender
  const [starting, setStarting] = useState(false);
  const [refreshError, setRefreshError] = useState<PlaylistsError | null>(null);

  const nextRunMs = data?.enabled && data.nextRunAt ? Date.parse(data.nextRunAt) : null;
  // a sync is going, or the timer is due: read the status again until it is over
  const waiting = Boolean(data?.running) || (nextRunMs !== null && now > 0 && nextRunMs <= now);

  useEffect(() => {
    if (nextRunMs === null) return;
    const tick = () => setNow(Date.now());
    queueMicrotask(tick);
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextRunMs]);

  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(retry, POLL_MS);
    return () => clearTimeout(id);
  }, [waiting, data, retry]);

  async function refreshNow() {
    setStarting(true);
    setRefreshError(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      if (!res.ok) setRefreshError(errorFor(res.status, await res.json().catch(() => ({})), "Could not start the sync."));
    } catch {
      setRefreshError(networkError);
    } finally {
      setStarting(false);
      retry();
    }
  }

  if (error) return <ErrorBanner error={error} onRetry={retry} />;
  if (!data) return null;

  const last = data.last;
  const spotify = last?.spotify;
  const soundcloud = last?.soundcloud;

  return (
    <section className={`${panel} flex flex-col gap-3 text-sm`} aria-labelledby="auto-sync">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="auto-sync" className="font-medium">
          Automatic sync
        </h2>
        <Button size="sm" variant="secondary" onClick={refreshNow} disabled={starting || data.running}>
          {data.running ? "Syncing…" : "Refresh now"}
        </Button>
      </div>

      {refreshError && <ErrorBanner error={refreshError} onRetry={refreshNow} />}

      {!data.enabled ? (
        <p className="text-muted">
          Off. The playlists are only read again when you click “Refresh”. To turn it on, set <code>SYNC_EVERY_MINUTES</code>{" "}
          in <code>backend/.env</code> (e.g. 60), then restart the backend.
        </p>
      ) : (
        <p className="text-muted">
          Every {data.everyMinutes} min: Spotify, SoundCloud, then the sets that follow their source playlists.{" "}
          {data.running
            ? "Running now."
            : nextRunMs !== null &&
              now > 0 && (
                <>
                  Next run in{" "}
                  <time
                    dateTime={data.nextRunAt ?? undefined}
                    title={formatDate(data.nextRunAt) ?? undefined}
                    className="font-medium tabular-nums text-foreground"
                  >
                    {nextRunMs > now ? formatCountdown(nextRunMs - now) : "a moment"}
                  </time>
                  .
                </>
              )}
        </p>
      )}

      {data.spotifyReconnect && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-800 dark:text-amber-400"
        >
          <span>Spotify access was revoked or expired: the automatic sync of Spotify waits until you reconnect.</span>
          <Button size="sm" onClick={onReconnect} disabled={reconnectDisabled}>
            <SpotifyIcon className="h-4 w-4" />
            Reconnect Spotify
          </Button>
        </div>
      )}

      {last ? (
        <div className="flex flex-col gap-1">
          <p>
            Last run: {formatDate(last.at)}
            {last.manual && " (Refresh now)"}
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {spotify && (
              <li>
                Spotify:{" "}
                {spotify.status === "ok"
                  ? `${plural(spotify.changed, "playlist")} changed`
                  : spotify.status === "reconnect"
                    ? "to reconnect"
                    : `failed (${spotify.error}), tried again at the next run`}
              </li>
            )}
            {soundcloud && (
              <li>
                SoundCloud:{" "}
                {soundcloud.status === "ok"
                  ? `${plural(soundcloud.playlists, "playlist")} read` + (soundcloud.failed ? `, ${soundcloud.failed} not readable` : "")
                  : soundcloud.status === "waiting"
                    ? `waiting after an error, next try after ${formatDate(soundcloud.retryAt)}`
                    : `failed (${soundcloud.error}), next try after ${formatDate(soundcloud.retryAt)}`}
              </li>
            )}
            <li>
              Sets:{" "}
              {last.sets.sets === 0
                ? "none follows its source playlists"
                : `${plural(last.sets.added, "track")} added` +
                  (last.sets.marked ? `, ${plural(last.sets.marked, "track")} no longer in the source` : "") +
                  ` (${plural(last.sets.sets, "set")} followed)`}
            </li>
          </ul>
          {last.sets.unreadable.length > 0 && (
            <div className="mt-1">
              <p>Source playlists skipped (their tracks could not be read):</p>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {last.sets.unreadable.map((s) => (
                  <li key={`${s.setId}:${s.platform}:${s.id}`}>
                    <Link href={`/meta/${s.setId}`} className="underline">
                      {s.setName}
                    </Link>
                    : {s.name ?? s.id} ({platformNames[s.platform as keyof typeof platformNames] ?? s.platform})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="text-muted">No run yet since the backend started.</p>
      )}
    </section>
  );
}
