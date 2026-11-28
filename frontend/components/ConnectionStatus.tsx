import { Button } from "@/components/ui/Button";
import { SpotifyIcon } from "@/components/SpotifyIcon";

interface ConnectionStatusProps {
  connected: boolean;
  username?: string | null;
  onDisconnect: () => void;
  disabled?: boolean;
}

/** Spotify connection badge (connected / disconnected) with a "Disconnect" button. */
export function ConnectionStatus({ connected, username, onDisconnect, disabled }: ConnectionStatusProps) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3" role="status">
      <span
        className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
          connected
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
            : "bg-foreground/10 text-foreground/70"
        }`}
      >
        <SpotifyIcon className="h-4 w-4" />
        {connected ? (username ? `Spotify connected as ${username}` : "Spotify connected") : "Spotify disconnected"}
      </span>

      {connected && (
        <Button variant="outline" size="sm" onClick={onDisconnect} disabled={disabled}>
          Disconnect
        </Button>
      )}
    </div>
  );
}
