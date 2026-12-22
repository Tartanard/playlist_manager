"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { DownloadForm } from "@/components/DownloadForm";
import { DownloadedFiles } from "@/components/DownloadedFiles";
import { DownloadJobItem } from "@/components/DownloadJobItem";
import { ErrorBanner } from "@/components/ErrorBanner";
import { useDownloads } from "@/hooks/useDownloads";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";

/** Save the audio of YouTube links into a folder of the computer running the backend. */
export default function DownloadsPage() {
  const router = useRouter();
  const { session, loading, busy, login } = useSpotifyAuth();
  const { data, error, actionError, add, remove, retry } = useDownloads(Boolean(session));
  const signedOut = !loading && !session;

  useEffect(() => {
    if (signedOut) router.replace("/");
  }, [signedOut, router]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Downloads</h1>

      {data?.enabled && (
        <p className="text-sm text-muted wrap-anywhere">
          Files are saved in <code className="text-foreground">{data.directory}</code>
        </p>
      )}
      {data?.youtubeAccount === "ready" && (
        <p className="text-sm text-muted">YouTube account connected: 256 kb/s audio when it has Premium and YouTube offers it.</p>
      )}
      {(data?.youtubeAccount === "missing" || data?.youtubeAccount === "invalid") && (
        <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm wrap-anywhere">
          {data.youtubeAccount === "missing"
            ? "The YouTube cookies file was not found."
            : "The YouTube cookies file cannot be used, or its session has ended: export it again."}{" "}
          Downloads continue in standard quality (<code>YTDLP_COOKIES_FILE</code>).
        </p>
      )}
      {data && !data.enabled && (
        <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm wrap-anywhere">
          Downloads are turned off. Set <code>DOWNLOAD_DIR</code> in <code>backend/.env</code>, then restart the backend.
        </p>
      )}
      {error && <ErrorBanner error={error} onRetry={retry} onReconnect={login} reconnectDisabled={busy} />}

      <DownloadForm onSubmit={add} disabled={!data?.enabled} />

      <section aria-labelledby="jobs" className="flex flex-col gap-3">
        <h2 id="jobs" className="font-medium">
          Your downloads
        </h2>
        {actionError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {actionError.message}
          </p>
        )}
        {!data && !error && (
          <p role="status" className="text-sm text-muted">
            Loading…
          </p>
        )}
        {data?.jobs.length === 0 && <p className="text-sm text-muted">No download since the server started.</p>}
        <ul aria-labelledby="jobs" className="flex flex-col gap-3">
          {data?.jobs.map((job) => (
            <DownloadJobItem key={job.id} job={job} onRemove={remove} />
          ))}
        </ul>
      </section>

      {data?.enabled && <DownloadedFiles files={data.files} />}
    </main>
  );
}
