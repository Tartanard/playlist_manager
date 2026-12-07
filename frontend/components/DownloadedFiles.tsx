"use client";

import { useRef, useState } from "react";
import { AddToSetDialog } from "@/components/AddToSetDialog";
import { Button } from "@/components/ui/Button";
import { panel } from "@/components/ui/styles";
import type { DownloadedFile } from "@/types/download";

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;
const source = (name: string) => `/api/downloads/file?name=${encodeURIComponent(name)}`;

/** "<folder>/<file>" (a playlist or a set) or "<file>" (at the root) */
const folderOf = (name: string) => (name.includes("/") ? name.slice(0, name.indexOf("/")) : null);
const fileOf = (name: string) => name.slice(name.indexOf("/") + 1);

interface Group {
  folder: string | null;
  files: DownloadedFile[];
}

/** The files by folder, the folder with the most recent file first (the files come most recent first) */
function byFolder(files: DownloadedFile[]): Group[] {
  const groups = new Map<string | null, Group>();
  for (const file of files) {
    const folder = folderOf(file.name);
    const group = groups.get(folder) ?? { folder, files: [] };
    group.files.push(file);
    groups.set(folder, group);
  }
  return [...groups.values()];
}

/**
 * The audio files of the download folder, grouped by folder (a playlist or a set is downloaded
 * into a folder named after it): they stay listed after the server restarts.
 * One player for all of them, so that only one sound plays at a time. Selected files can be
 * added to a set.
 */
export function DownloadedFiles({ files }: { files: DownloadedFile[] | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  // a selected file may have left the folder since
  const chosen = (files ?? []).filter((f) => selected.has(f.name)).map((f) => f.name);
  const all = files !== null && files.length > 0 && chosen.length === files.length;

  function select(names: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const name of names) {
        if (on) next.add(name);
        else next.delete(name);
      }
      return next;
    });
  }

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
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={all}
              onChange={(e) => setSelected(new Set(e.target.checked ? files.map((f) => f.name) : []))}
            />
            Select all
          </label>
          <Button size="sm" onClick={() => setAdding(true)} disabled={chosen.length === 0}>
            Add to a set{chosen.length > 0 && ` (${chosen.length})`}
          </Button>
        </div>
      )}
      {adding && (
        <AddToSetDialog
          files={chosen}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setSelected(new Set());
          }}
        />
      )}
      {files && files.length > 0 && (
        <ul aria-labelledby="folder" className={`${panel} flex flex-col gap-3 text-sm`}>
          {byFolder(files).map((group) => {
            const rows = group.files.map((file) => {
              const action = playing && current === file.name ? "Pause" : "Play";
              return (
                <li key={file.name} className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selected.has(file.name)}
                    onChange={(e) => select([file.name], e.target.checked)}
                    aria-label={`Select ${file.name}`}
                    className="shrink-0"
                  />
                  <Button size="sm" variant="outline" className="w-16 shrink-0" onClick={() => toggle(file.name)} aria-label={`${action} ${file.name}`}>
                    {action}
                  </Button>
                  <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
                    <span className={`min-w-0 wrap-anywhere ${current === file.name ? "font-medium" : ""}`}>{fileOf(file.name)}</span>
                    <span className="text-muted tabular-nums">
                      {megabytes(file.size)} · {new Date(file.modifiedAt).toLocaleDateString("en-GB")}
                    </span>
                  </div>
                </li>
              );
            });
            if (group.folder === null) return rows;

            const names = group.files.map((f) => f.name);
            return (
              <li key={`folder:${group.folder}`} className="flex flex-col gap-3">
                <label className="flex items-center gap-3 font-medium">
                  <input
                    type="checkbox"
                    checked={names.every((name) => selected.has(name))}
                    onChange={(e) => select(names, e.target.checked)}
                    aria-label={`Select the folder ${group.folder}`}
                    className="shrink-0"
                  />
                  <span className="min-w-0 wrap-anywhere">
                    {group.folder}/ <span className="font-normal text-muted">({names.length})</span>
                  </span>
                </label>
                <ul aria-label={`Folder ${group.folder}`} className="flex flex-col gap-3 border-l border-line pl-4">
                  {rows}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
