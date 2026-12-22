import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { coverStyle } from "@/lib/cover";
import { platformNames, playlistHref } from "@/lib/platforms";
import type { Track } from "@/types/playlist";

function formatDuration(ms: number | null) {
  if (ms === null) return "";
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type Props = {
  track: Track;
  /** position in the playlist, starting at 1 */
  number?: number;
  /** search results: the playlists containing the track */
  playlists?: { id: string; name: string }[];
  /** name the platform of the track (lists mixing platforms) */
  showPlatform?: boolean;
  /** button at the end of the row */
  children?: ReactNode;
};

/** One track row, 56px high (TrackList relies on it). No audio preview: Spotify no longer provides it reliably. */
export function TrackItem({ track, number, playlists, showPlatform, children }: Props) {
  const { platform } = track;
  return (
    <div className="flex h-14 items-center gap-3 border-b border-line px-2">
      {number !== undefined && <span className="w-10 shrink-0 text-right text-sm text-muted">{number}</span>}
      {track.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.imageUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded object-cover" />
      ) : (
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded text-white/70"
          style={coverStyle(`${track.title} ${track.artist}`)}
          aria-hidden="true"
        >
          ♪
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={track.title}>
          {track.externalUrl ? (
            <a href={track.externalUrl} target="_blank" rel="noreferrer" className="hover:underline">
              {track.title}
            </a>
          ) : (
            track.title
          )}
        </p>
        <p className="truncate text-sm text-muted">
          {track.artist}
          {playlists && " · in "}
          {playlists?.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ", "}
              {platform === "local" ? (
                p.name
              ) : (
                <Link href={playlistHref(platform, p.id)} className="underline">
                  {p.name}
                </Link>
              )}
            </span>
          ))}
        </p>
      </div>
      {!playlists && <p className="hidden w-1/4 truncate text-sm text-muted md:block">{track.album}</p>}
      {showPlatform && (
        <Badge tone={track.platform === "soundcloud" ? "soundcloud" : track.platform === "local" ? "info" : "neutral"}>
          {platformNames[track.platform]}
        </Badge>
      )}
      <span className={`shrink-0 text-sm tabular-nums text-muted ${showPlatform ? "hidden sm:inline" : ""}`}>
        {formatDuration(track.durationMs)}
      </span>
      {children}
    </div>
  );
}
