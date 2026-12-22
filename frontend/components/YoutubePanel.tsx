"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { field, panel } from "@/components/ui/styles";
import type { PlaylistsError } from "@/lib/errors";
import type { DownloadFormat } from "@/types/download";
import type { YoutubeRun, YoutubeVideo } from "@/types/playlist";

type Props = {
  run: YoutubeRun | null;
  error: PlaylistsError | null;
  busy: boolean;
  /** a refresh will start a run, after the run of another set */
  queued?: boolean;
  /** Spotify and SoundCloud tracks of the set */
  platformTracks: number;
  onStart: (format: DownloadFormat) => void;
  onCancel: () => void;
};

const minutes = (seconds?: number | null) =>
  seconds ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}` : "";

function VideoLink({ video }: { video: YoutubeVideo }) {
  return (
    <a href={video.url} target="_blank" rel="noreferrer" className="underline wrap-anywhere">
      {video.title ?? video.url}
      {video.durationSec ? ` (${minutes(video.durationSec)})` : ""}
    </a>
  );
}

function current(run: YoutubeRun) {
  const index = run.items.findIndex((i) => i.status === "searching" || i.status === "downloading");
  if (index < 0) return null;
  const item = run.items[index];
  const name = `“${item.title ?? "Unknown track"}”`;
  const doing = item.status === "searching" ? `Searching ${name}…` : `Downloading ${name} · ${item.progress ?? 0}%`;
  return { position: index + 1, doing };
}

/** "Download from YouTube": progress of the set's run, then what was skipped or failed and why. */
export function YoutubePanel({ run, error, busy, queued = false, platformTracks, onStart, onCancel }: Props) {
  const [format, setFormat] = useState<DownloadFormat>("m4a");
  const running = run?.status === "running";
  const now = running ? current(run) : null;
  const handled = run ? run.counts.total - run.counts.waiting : 0;
  const problems = run?.items.filter((i) => i.status === "skipped" || i.status === "failed") ?? [];

  return (
    <section aria-labelledby="youtube" className={`${panel} flex flex-col gap-3 text-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="youtube" className="text-base font-semibold">
          YouTube
        </h2>
        {running ? (
          <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as DownloadFormat)}
              aria-label="Audio format"
              className={`${field} h-8`}
            >
              <option value="m4a">m4a</option>
              <option value="mp3">mp3</option>
            </select>
            <Button size="sm" onClick={() => onStart(format)} disabled={busy || queued || platformTracks === 0}>
              Download from YouTube
            </Button>
          </div>
        )}
      </div>

      {queued && !running && (
        <p className="text-muted" role="status">
          Waiting: the new tracks are downloaded once the download of another set is over.
        </p>
      )}

      {!run && !queued && (
        <p className="text-muted">
          Finds each Spotify and SoundCloud track on YouTube (same length and title, no live version, cover or remix
          unless the track is one) and downloads it into the download folder. Tracks already downloaded are skipped.
        </p>
      )}

      {error && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {error.message}
        </p>
      )}

      {run && (
        <div className="flex flex-col gap-2" role="status">
          {running && (
            <>
              <progress value={handled} max={Math.max(run.counts.total, 1)} aria-label="Tracks handled" className="w-full" />
              <p className="wrap-anywhere">
                Track {now?.position ?? handled} of {run.counts.total}
                {now && ` · ${now.doing}`}
              </p>
            </>
          )}
          {run.status === "cancelled" && <p>Cancelled. The files already downloaded stay.</p>}
          {run.error && <p className="text-red-700 dark:text-red-400">{run.error}</p>}
          <p className="text-muted">
            {run.counts.done} downloaded · {run.counts.already} already there · {run.counts.skipped} skipped ·{" "}
            {run.counts.failed} failed
          </p>
        </div>
      )}

      {problems.length > 0 && (
        <details>
          <summary className="cursor-pointer">Skipped or failed ({problems.length})</summary>
          <p className="pt-2 text-muted">
            A Refresh does not search again the tracks YouTube has no match for. “Download from YouTube” does.
          </p>
          <ul className="flex flex-col gap-2 pt-2">
            {problems.map((item) => (
              <li key={`${item.platform}:${item.id}`} className="wrap-anywhere">
                <span className="font-medium">{item.title ?? "Unknown track"}</span>
                {item.artist && <span className="text-muted"> · {item.artist}</span>}
                <br />
                <span className="text-muted">{item.reason}</span>
                {item.closest && (
                  <>
                    <br />
                    Closest result: <VideoLink video={item.closest} />. If it is right, paste its link on the
                    Downloads page.
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
