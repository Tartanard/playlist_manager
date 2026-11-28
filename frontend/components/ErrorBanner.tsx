import { Button } from "@/components/ui/Button";
import { SpotifyIcon } from "@/components/SpotifyIcon";
import type { PlaylistsError } from "@/lib/errors";

type Props = {
  error: PlaylistsError;
  onRetry: () => void;
  onReconnect?: () => void;
  reconnectDisabled?: boolean;
};

export function ErrorBanner({ error, onRetry, onReconnect, reconnectDisabled }: Props) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-400"
    >
      <span>{error.message}</span>
      {error.code === "reauth" && onReconnect ? (
        <Button size="sm" onClick={onReconnect} disabled={reconnectDisabled}>
          <SpotifyIcon className="h-4 w-4" />
          Reconnect Spotify
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
