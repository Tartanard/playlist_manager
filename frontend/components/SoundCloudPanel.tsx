"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { useSoundCloudPlaylists } from "@/hooks/useSoundCloudPlaylists";
import { playlistHref } from "@/lib/platforms";

type Props = { soundcloud: ReturnType<typeof useSoundCloudPlaylists>; disabled?: boolean };

/** Paste a SoundCloud profile link (likes + public playlists) or a playlist link. */
export function SoundCloudPanel({ soundcloud, disabled }: Props) {
  const { data, busy, add, refresh, removeProfile } = soundcloud;
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof add>>>({});
  const profile = data?.profile;
  const hasLinks = Boolean(profile) || (data?.playlists.length ?? 0) > 0;
  // forget the confirmation of a playlist that was removed since
  const added = data?.playlists.some((p) => p.id === result.playlist?.id) ? result.playlist : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setResult({});
    const next = await add(url.trim());
    setResult(next);
    if (!next.error) setUrl("");
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-foreground/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">
          SoundCloud
          {profile && (
            <a href={profile.url} target="_blank" rel="noreferrer" className="ml-2 text-sm font-normal underline">
              {profile.name ?? profile.url}
            </a>
          )}
        </h2>
        {hasLinks && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={refresh} disabled={disabled || busy}>
              {busy ? "Loading…" : "Refresh SoundCloud"}
            </Button>
            {profile && (
              <Button size="sm" variant="outline" onClick={removeProfile} disabled={disabled || busy}>
                Remove profile
              </Button>
            )}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="flex flex-wrap gap-3">
        <input
          type="text"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={500}
          placeholder={profile ? "Add a playlist link (private ones need their secret link)" : "https://soundcloud.com/your-name"}
          aria-label="SoundCloud profile or playlist link"
          className="h-10 min-w-56 flex-1 rounded-lg border border-foreground/20 bg-background px-3 text-sm"
        />
        <Button type="submit" variant="outline" disabled={disabled || busy || !url.trim()}>
          Add
        </Button>
      </form>

      {!hasLinks && (
        <p className="text-sm text-foreground/60">
          Paste your profile link to list your likes and public playlists. Only the link is saved.
        </p>
      )}
      {data?.error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          Your SoundCloud profile could not be read: {data.error}
        </p>
      )}
      {result.error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {result.error.message}
        </p>
      )}
      {added && (
        <p role="status" className="text-sm text-foreground/60">
          Added{" "}
          <Link href={playlistHref("soundcloud", added.id)} className="underline">
            {added.name}
          </Link>
          {added.accessible === false ? " (without its track list, SoundCloud did not return it)" : ""}.
        </p>
      )}
      {data?.loading && (
        <p role="status" className="text-sm text-foreground/60">
          Reading SoundCloud tracks… The search finds them once loaded.
        </p>
      )}
    </section>
  );
}
