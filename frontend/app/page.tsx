"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ConnectionStatus } from "@/components/ConnectionStatus";
import { SpotifyIcon } from "@/components/SpotifyIcon";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";

export default function Home() {
  const { session, isConnected, busy, error, login, logout } = useSpotifyAuth();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-24 text-center">
      <section className="flex max-w-xl flex-col items-center gap-4">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Playlist Finder</h1>
        <p className="text-lg leading-8 text-foreground/70">
          Find, compare and merge your playlists from Spotify, YouTube and SoundCloud in one place.
        </p>
      </section>

      {error && (
        <p
          role="alert"
          className="max-w-md rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      )}

      {session ? (
        <ConnectionStatus
          connected={isConnected}
          username={session.user?.name}
          onDisconnect={logout}
          disabled={busy}
        />
      ) : null}

      {isConnected && (
        <Link
          href="/dashboard"
          className="inline-flex h-12 items-center justify-center rounded-full bg-emerald-500 px-7 text-base font-medium text-black transition-colors hover:bg-emerald-400"
        >
          Open my playlists
        </Link>
      )}

      {!isConnected && (
        <Button size="lg" onClick={login} disabled={busy}>
          <SpotifyIcon />
          {busy ? "Redirecting…" : session ? "Reconnect Spotify" : "Connect Spotify"}
        </Button>
      )}
    </main>
  );
}
