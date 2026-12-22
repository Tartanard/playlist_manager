"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { field, panel } from "@/components/ui/styles";
import type { PlaylistsError } from "@/lib/errors";
import type { DownloadFormat, DownloadRequest } from "@/types/download";

const formats: { value: DownloadFormat; label: string }[] = [
  { value: "m4a", label: "m4a (no re-encoding)" },
  { value: "mp3", label: "mp3 (re-encoded)" },
];

type Props = {
  onSubmit: (input: DownloadRequest) => Promise<PlaylistsError | undefined>;
  disabled?: boolean;
};

/** A YouTube link, the audio format, and whether to take its whole playlist. */
export function DownloadForm({ onSubmit, disabled }: Props) {
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<DownloadFormat>("m4a");
  const [wholePlaylist, setWholePlaylist] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);
  // only a link with list= names a playlist
  const hasList = /[?&]list=[^&#]/.test(url);
  // a /playlist link has no video of its own: the backend always takes the whole list
  const listOnly = hasList && /^\s*https?:\/\/[^/?#]+\/playlist\?/i.test(url);
  const playlist = listOnly || (hasList && wholePlaylist);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const refused = await onSubmit({ url: url.trim(), format, playlist });
    setBusy(false);
    if (refused) setError(refused);
    else {
      setUrl("");
      setWholePlaylist(false);
    }
  }

  return (
    <form onSubmit={submit} className={panel}>
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4 disabled:opacity-60">
        <label className="flex flex-col gap-1 text-sm font-medium">
          YouTube link
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            maxLength={500}
            placeholder="https://www.youtube.com/watch?v=…"
            className={`${field} h-10 w-full min-w-0 font-normal`}
          />
        </label>

        <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <legend className="mb-1 font-medium">Format</legend>
          {formats.map(({ value, label }) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="format" value={value} checked={format === value} onChange={() => setFormat(value)} className="accent-accent" />
              {label}
            </label>
          ))}
        </fieldset>

        <div className="text-sm">
          <label className={`flex items-center gap-2 ${hasList ? "" : "text-muted"}`}>
            <input
              type="checkbox"
              checked={playlist}
              onChange={(e) => setWholePlaylist(e.target.checked)}
              disabled={!hasList || listOnly}
              aria-describedby="playlist-hint"
              className="accent-accent"
            />
            Download the whole playlist
          </label>
          <p id="playlist-hint" className="mt-1 text-muted">
            {listOnly ? (
              "This is a playlist link: all its videos will be downloaded (200 at most)."
            ) : (
              <>
                Available when the link contains <code>list=</code>.
              </>
            )}
          </p>
        </div>

        <p className="text-sm text-muted">Only download your own videos or freely licensed content.</p>

        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error.message}
          </p>
        )}

        <Button type="submit" disabled={busy || !url.trim()} className="self-start">
          {busy ? "Adding…" : "Download"}
        </Button>
      </fieldset>
    </form>
  );
}
