import { Badge } from "@/components/ui/Badge";
import type { TrackDownload } from "@/types/playlist";

/** A downloaded file of the set that is no longer in the folder: its row stays, marked */
export const NotFound = () => (
  <Badge tone="warning" title="This file is no longer in the download folder. It stays in the set: put it back, or remove it.">
    Not found
  </Badge>
);

/** A track that left the source playlists it came from: kept in the set, marked */
export const SourceRemoved = () => (
  <Badge tone="warning" title="This track was removed from its source playlist. It stays in the set: remove it by hand if you want.">
    No longer in the source
  </Badge>
);

/** A platform track whose audio was downloaded from YouTube; links to the video */
export function Downloaded({ download }: { download: TrackDownload }) {
  if (!download.available) {
    return (
      <Badge tone="warning" title={`The downloaded file is no longer in the folder: ${download.fileName}`}>
        File gone
      </Badge>
    );
  }
  const badge = (
    <Badge tone="info" title={`Downloaded: ${download.fileName}`}>
      Downloaded
    </Badge>
  );
  return download.youtubeUrl ? (
    <a href={download.youtubeUrl} target="_blank" rel="noreferrer" aria-label={`Downloaded: ${download.fileName}. Open the YouTube video`} className="shrink-0 hover:opacity-80">
      {badge}
    </a>
  ) : (
    badge
  );
}
