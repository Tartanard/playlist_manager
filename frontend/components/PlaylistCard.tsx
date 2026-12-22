import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { coverStyle } from "@/lib/cover";
import { platformNames, playlistHref } from "@/lib/platforms";
import type { Playlist } from "@/types/playlist";

export function trackLabel(n: number) {
  return `${n} track${n === 1 ? "" : "s"}`;
}

/** One playlist in the dashboard grid: cover, name, owner, track count, access status. */
export function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const notAccessible = playlist.accessible === false;

  return (
    <article className="group relative flex h-full flex-col gap-3 rounded-xl border border-line bg-surface p-3 transition duration-200 hover:-translate-y-0.5 hover:border-accent/70 hover:shadow-lg hover:shadow-accent/10 focus-within:border-accent">
      <div className="relative aspect-square overflow-hidden rounded-lg bg-foreground/10 shadow-sm">
        {playlist.imageUrl ? (
          // Spotify covers come from several CDNs: a plain <img> avoids maintaining an image allowlist
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={playlist.imageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center text-5xl text-white/70 transition-transform duration-300 group-hover:scale-105"
            style={coverStyle(playlist.name)}
            aria-hidden="true"
          >
            ♪
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="truncate font-medium" title={playlist.name}>
          {/* the ::after overlay makes the whole card clickable */}
          <Link
            href={playlistHref(playlist.platform, playlist.id)}
            className="after:absolute after:inset-0 after:rounded-xl hover:underline"
          >
            {playlist.name}
          </Link>
        </h3>
        <p className="truncate text-sm text-muted">
          {/* a SoundCloud import without track list does not know the count */}
          {notAccessible && !playlist.trackCount ? platformNames[playlist.platform] : trackLabel(playlist.trackCount)}
          {playlist.ownerName && !playlist.isOwner ? ` · by ${playlist.ownerName}` : ""}
        </p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {playlist.platform !== "spotify" && (
            <Badge tone="soundcloud">
              {platformNames[playlist.platform]}
            </Badge>
          )}
          {playlist.collaborative && (
            <Badge tone="info">
              Collaborative
            </Badge>
          )}
          {notAccessible && (
            <Badge
              tone="warning"
              title={
                playlist.platform === "spotify"
                  ? "Spotify only lets this app read the tracks of playlists you own or collaborate on."
                  : undefined
              }
            >
              Tracks not accessible
            </Badge>
          )}
        </div>
      </div>
    </article>
  );
}

/** Grey placeholder shown while the playlists load. */
export function PlaylistCardSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3 rounded-xl border border-line p-3" aria-hidden="true">
      <div className="aspect-square rounded-lg bg-foreground/10" />
      <div className="h-4 w-3/4 rounded bg-foreground/10" />
      <div className="h-3 w-1/2 rounded bg-foreground/10" />
    </div>
  );
}
