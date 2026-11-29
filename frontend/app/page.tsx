"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ConnectionStatus } from "@/components/ConnectionStatus";
import { SpotifyIcon } from "@/components/SpotifyIcon";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";

export default function Home() {
  const { session, isConnected, busy, error, login, logout } = useSpotifyAuth();

  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-8 px-6 py-24 text-center">
      <div className="absolute top-3 right-4">
        <ThemeToggle />
      </div>
      <section className="flex max-w-xl flex-col items-center gap-4">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Playlist Finder</h1>
        <p className="text-lg leading-8 text-muted">
          Find your tracks from Spotify and SoundCloud and prepare your sets in one place.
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
          className="inline-flex h-12 items-center justify-center rounded-lg bg-accent px-7 text-base font-medium text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          Open my library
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
