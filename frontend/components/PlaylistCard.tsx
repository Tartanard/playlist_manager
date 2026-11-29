import Link from "next/link";
import { platformNames, playlistHref } from "@/lib/platforms";
import type { Playlist } from "@/types/playlist";

export function trackLabel(n: number) {
  return `${n} track${n === 1 ? "" : "s"}`;
}

/** One playlist in the dashboard grid: cover, name, owner, track count, access status. */
export function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const notAccessible = playlist.accessible === false;

  return (
    <article className="group relative flex h-full flex-col gap-3 rounded-xl border border-foreground/10 p-3 transition-colors hover:bg-foreground/5">
      <div className="relative aspect-square overflow-hidden rounded-lg bg-foreground/10">
        {playlist.imageUrl ? (
          // Spotify covers come from several CDNs: a plain <img> avoids maintaining an image allowlist
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={playlist.imageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-4xl text-foreground/30" aria-hidden="true">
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
        <p className="truncate text-sm text-foreground/60">
          {/* a SoundCloud import without track list does not know the count */}
          {notAccessible && !playlist.trackCount ? platformNames[playlist.platform] : trackLabel(playlist.trackCount)}
          {playlist.ownerName && !playlist.isOwner ? ` · by ${playlist.ownerName}` : ""}
        </p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {playlist.platform !== "spotify" && (
            <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-xs text-orange-700 dark:text-orange-400">
              {platformNames[playlist.platform]}
            </span>
          )}
          {playlist.collaborative && (
            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs text-sky-700 dark:text-sky-400">
              Collaborative
            </span>
          )}
          {notAccessible && (
            <span
              className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-400"
              title={
                playlist.platform === "spotify"
                  ? "Spotify only lets this app read the tracks of playlists you own or collaborate on."
                  : undefined
              }
            >
              Tracks not accessible
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

/** Grey placeholder shown while the playlists load. */
export function PlaylistCardSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3 rounded-xl border border-foreground/10 p-3" aria-hidden="true">
      <div className="aspect-square rounded-lg bg-foreground/10" />
      <div className="h-4 w-3/4 rounded bg-foreground/10" />
      <div className="h-3 w-1/2 rounded bg-foreground/10" />
    </div>
  );
}
