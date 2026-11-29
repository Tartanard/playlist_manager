"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { panel } from "@/components/ui/styles";
import type { DownloadedFile } from "@/types/download";

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;
const source = (name: string) => `/api/downloads/file?name=${encodeURIComponent(name)}`;

/**
 * The audio files of the download folder: they stay listed after the server restarts.
 * One player for all of them, so that only one sound plays at a time.
 */
export function DownloadedFiles({ files }: { files: DownloadedFile[] | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  function toggle(name: string) {
    const player = audio.current;
    if (!player) return;
    if (name !== current || failed) {
      setCurrent(name);
      setFailed(false);
      player.src = source(name);
    } else if (!player.paused) {
      player.pause();
      return;
    }
    // refused or interrupted: what the player shows (and onError) says it
    player.play().catch(() => {});
  }

  return (
    <section aria-labelledby="folder" className="flex flex-col gap-3">
      <h2 id="folder" className="font-medium">
        Files in the folder
      </h2>

      <div hidden={!current} className={`${panel} sticky top-2 z-10 flex flex-col gap-2 text-sm`}>
        <p className="wrap-anywhere">{current}</p>
        <audio
          ref={audio}
          controls
          aria-label="Player"
          className="w-full"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => {
            setPlaying(false);
            setFailed(true);
          }}
        />
        {failed && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            This file cannot be played: it was moved or deleted, or your browser cannot read it.
          </p>
        )}
      </div>

      {files === null && <p className="text-sm text-red-700 dark:text-red-400">The download folder cannot be read.</p>}
      {files?.length === 0 && <p className="text-sm text-muted">No audio file yet.</p>}
      {files && files.length > 0 && (
        <ul aria-labelledby="folder" className={`${panel} flex flex-col gap-3 text-sm`}>
          {files.map((file) => {
            const action = playing && current === file.name ? "Pause" : "Play";
            return (
              <li key={file.name} className="flex items-center gap-3">
                <Button size="sm" variant="outline" className="w-16 shrink-0" onClick={() => toggle(file.name)} aria-label={`${action} ${file.name}`}>
                  {action}
                </Button>
                <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
                  <span className={`min-w-0 wrap-anywhere ${current === file.name ? "font-medium" : ""}`}>{file.name}</span>
                  <span className="text-muted tabular-nums">
                    {megabytes(file.size)} · {new Date(file.modifiedAt).toLocaleDateString("en-GB")}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
