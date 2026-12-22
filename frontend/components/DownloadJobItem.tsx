"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { panel } from "@/components/ui/styles";
import { isUnfinished } from "@/hooks/useDownloads";
import type { DownloadJob, DownloadStatus } from "@/types/download";

const statuses: Record<DownloadStatus, { label: string; tone?: "info" | "warning" }> = {
  queued: { label: "Queued" },
  running: { label: "Downloading", tone: "info" },
  done: { label: "Done" },
  error: { label: "Failed", tone: "warning" },
  cancelled: { label: "Cancelled" },
};

type Props = { job: DownloadJob; onRemove: (id: string) => Promise<void> };

/** One download: where it stands, what it produced, and the button to cancel or remove it. */
export function DownloadJobItem({ job, onRemove }: Props) {
  const [busy, setBusy] = useState(false);
  const name = job.title ?? job.url;
  const action = isUnfinished(job) ? "Cancel" : "Remove";
  const { label, tone } = statuses[job.status];
  const progress = Math.round(job.progress);

  async function remove() {
    setBusy(true);
    await onRemove(job.id);
    setBusy(false);
  }

  return (
    <li className={`${panel} flex flex-col gap-2`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 flex-1 basis-48 font-medium wrap-anywhere">{name}</h3>
        <Button size="sm" variant="outline" onClick={remove} disabled={busy} aria-label={`${action} ${name}`}>
          {action}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Badge tone={tone}>{label}</Badge>
        <span>{job.format}</span>
        {job.source && (
          <span>
            From YouTube: {job.source.codec} {job.source.kbps} kb/s
          </span>
        )}
        {job.playlist && <span>Playlist</span>}
        {job.itemIndex !== null && job.itemCount !== null && (job.playlist || job.itemCount > 1) && (
          <span>
            Item {job.itemIndex} of {job.itemCount}
          </span>
        )}
      </div>

      {job.status === "running" && (
        <div className="flex items-center gap-3">
          <progress value={progress} max={100} aria-label={`Progress of ${name}`} className="h-2 min-w-0 flex-1 accent-accent" />
          <span className="text-sm text-muted tabular-nums">{progress}%</span>
        </div>
      )}

      {job.files.length > 0 && (
        <ul aria-label="Files" className="flex flex-col gap-1 text-sm wrap-anywhere">
          {job.files.map((file) => (
            <li key={file}>{file}</li>
          ))}
        </ul>
      )}

      {job.error && <p className="text-sm text-red-700 wrap-anywhere dark:text-red-400">{job.error}</p>}
    </li>
  );
}
