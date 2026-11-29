import { panel } from "@/components/ui/styles";
import type { DownloadedFile } from "@/types/download";

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** The audio files of the download folder: they stay listed after the server restarts. */
export function DownloadedFiles({ files }: { files: DownloadedFile[] | null }) {
  return (
    <section aria-labelledby="folder" className="flex flex-col gap-3">
      <h2 id="folder" className="font-medium">
        Files in the folder
      </h2>
      {files === null && <p className="text-sm text-red-700 dark:text-red-400">The download folder cannot be read.</p>}
      {files?.length === 0 && <p className="text-sm text-muted">No audio file yet.</p>}
      {files && files.length > 0 && (
        <ul aria-labelledby="folder" className={`${panel} flex flex-col gap-3 text-sm`}>
          {files.map((file) => (
            <li key={file.name} className="flex flex-wrap justify-between gap-x-4">
              <span className="min-w-0 wrap-anywhere">{file.name}</span>
              <span className="text-muted tabular-nums">
                {megabytes(file.size)} · {new Date(file.modifiedAt).toLocaleDateString("en-GB")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
