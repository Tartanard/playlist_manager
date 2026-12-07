"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { field } from "@/components/ui/styles";
import { trackLabel } from "@/components/PlaylistCard";
import { useApiData } from "@/hooks/useApiData";
import { errorFor, networkError, type PlaylistsError } from "@/lib/errors";
import type { MetaPlaylist } from "@/types/playlist";

type Props = {
  /** names of files of the download folder */
  files: string[];
  onClose: () => void;
  /** the files are in the set */
  onAdded: () => void;
};

const fileLabel = (count: number) => `${count} file${count > 1 ? "s" : ""}`;

/** Modal putting downloaded files at the end of a set, existing or new. Open while it is mounted. */
export function AddToSetDialog({ files, onClose, onAdded }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { data, error: loadError, retry } = useApiData<{ playlists: MetaPlaylist[] }>(
    "/api/meta-playlists",
    true,
    "Could not load your sets.",
  );
  const sets = data?.playlists;
  const [choice, setChoice] = useState<"existing" | "new" | null>(null);
  const [setId, setSetId] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlaylistsError | null>(null);

  // until the user picks: an existing set if there is one
  const mode = choice ?? (sets?.length ? "existing" : "new");
  const target = sets?.find((s) => s.id === setId) ?? sets?.[0];

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !files.length || (mode === "existing" && !target) || (mode === "new" && !name.trim())) return;
    setBusy(true);
    setError(null);
    const tracks = files.map((file) => ({ platform: "local", file }));
    const [url, body] =
      mode === "existing"
        ? [`/api/meta-playlists/${encodeURIComponent(target!.id)}/tracks`, { tracks }]
        : ["/api/meta-playlists", { name, tracks }];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(errorFor(res.status, answer, "Could not add the files to the set."));
        setBusy(false);
        return;
      }
      const playlist = (answer as { playlist: MetaPlaylist }).playlist;
      const open = { label: "Open", onClick: () => router.push(`/meta/${playlist.id}`) };
      if (mode === "existing") {
        const { added, duplicates } = answer as { added: number; duplicates: number };
        toast.success(
          `“${playlist.name}”: ${trackLabel(added)} added` + (duplicates ? `, ${duplicates} already there and skipped.` : "."),
          { action: open },
        );
      } else {
        toast.success(`Set “${playlist.name}” created with ${trackLabel(playlist.trackCount)}.`, { action: open });
      }
      onAdded();
    } catch {
      setError(networkError);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border border-line-strong bg-surface p-5 text-foreground backdrop:bg-black/50"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 id={titleId} className="text-lg font-semibold">
          Add {fileLabel(files.length)} to a set
        </h2>
        <p className="text-sm text-muted">
          They go at the end of the set. A file already in it is skipped. Nothing is sent to Spotify or SoundCloud.
        </p>

        {loadError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {loadError.message}{" "}
            <button type="button" onClick={retry} className="underline">
              Try again
            </button>
          </p>
        )}

        <fieldset className="flex flex-col gap-3" disabled={busy}>
          <legend className="sr-only">Set</legend>
          <label className="flex flex-col gap-2 text-sm">
            <span className="flex items-center gap-2">
              <input
                type="radio"
                name="target"
                checked={mode === "existing"}
                onChange={() => setChoice("existing")}
                disabled={!sets?.length}
              />
              An existing set
            </span>
            {mode === "existing" && (
              <select
                value={target?.id ?? ""}
                onChange={(e) => setSetId(e.target.value)}
                aria-label="Set"
                className={`${field} h-10`}
              >
                {sets?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({trackLabel(s.trackCount)})
                  </option>
                ))}
              </select>
            )}
          </label>
          {sets && sets.length === 0 && <p className="text-sm text-muted">You have no set yet.</p>}

          <label className="flex flex-col gap-2 text-sm">
            <span className="flex items-center gap-2">
              <input type="radio" name="target" checked={mode === "new"} onChange={() => setChoice("new")} />A new set
            </span>
            {mode === "new" && (
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
                placeholder="Name"
                aria-label="Name of the new set"
                className={`${field} h-10`}
                autoFocus
              />
            )}
          </label>
        </fieldset>

        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error.message}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !files.length || (mode === "existing" ? !target : !name.trim())}>
            {busy ? "Adding…" : mode === "new" ? "Create the set" : "Add"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
