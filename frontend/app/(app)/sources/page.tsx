"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AutoSyncStatus } from "@/components/AutoSyncStatus";
import { Button } from "@/components/ui/Button";
import { ConnectionStatus } from "@/components/ConnectionStatus";
import { ErrorBanner } from "@/components/ErrorBanner";
import { SoundCloudPanel } from "@/components/SoundCloudPanel";
import { SpotifyIcon } from "@/components/SpotifyIcon";
import { panel } from "@/components/ui/styles";
import { useSoundCloudPlaylists } from "@/hooks/useSoundCloudPlaylists";
import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";

/** Where the tracks come from: the Spotify account and the SoundCloud links. */
export default function SourcesPage() {
  const router = useRouter();
  const { session, isConnected, loading, busy, error, login, logout } = useSpotifyAuth();
  const soundcloud = useSoundCloudPlaylists(Boolean(session));
  const signedOut = !loading && !session;

  useEffect(() => {
    if (signedOut) router.replace("/");
  }, [signedOut, router]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Sources</h1>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      <section className={`${panel} flex flex-col items-start gap-3`}>
        <h2 className="font-medium">Spotify</h2>
        {loading ? (
          <p className="text-sm text-muted">Checking the connection…</p>
        ) : isConnected ? (
          <ConnectionStatus connected username={session?.user?.name} onDisconnect={logout} disabled={busy} />
        ) : (
          <Button onClick={login} disabled={busy}>
            <SpotifyIcon />
            Reconnect Spotify
          </Button>
        )}
      </section>

      {soundcloud.error && <ErrorBanner error={soundcloud.error} onRetry={soundcloud.retry} />}
      <SoundCloudPanel soundcloud={soundcloud} disabled={!session} />

      <AutoSyncStatus enabled={Boolean(session)} onReconnect={login} reconnectDisabled={busy} />
    </main>
  );
}
