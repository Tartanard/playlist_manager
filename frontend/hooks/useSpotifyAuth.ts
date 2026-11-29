"use client";

import { useCallback, useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";

const ERROR_MESSAGES: Record<string, string> = {
  access_denied: "You declined the Spotify authorization.",
  invalid_state: "The login request expired or was invalid. Please try again.",
  invalid_grant: "Spotify rejected the authorization code. Please try again.",
  backend_unreachable: "The server is unreachable. Please try again later.",
};
const DEFAULT_ERROR = "Spotify connection failed. Please try again.";

function messageFor(code: string) {
  return ERROR_MESSAGES[code] ?? DEFAULT_ERROR;
}

/**
 * Spotify authentication state for client components.
 *  - session: the NextAuth session (who is logged in)
 *  - isConnected: logged in AND the backend still holds valid Spotify tokens
 *    (the backend refreshes the access token when asked for the status)
 */
export function useSpotifyAuth() {
  const { data: session, status } = useSession();
  const [connected, setConnected] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Error sent back by the callback route (?auth_error=...): show it once, then clean the URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("auth_error");
    if (!code) return;
    params.delete("auth_error");
    const query = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : ""));
    queueMicrotask(() => setError(messageFor(code)));
  }, []);

  // Ask the backend whether Spotify is connected once we know there is a session
  useEffect(() => {
    if (status !== "authenticated") return;

    let cancelled = false;
    fetch("/api/auth/spotify/status")
      .then((res) => res.json())
      .then((data) => !cancelled && setConnected(Boolean(data.connected)))
      .catch(() => !cancelled && setConnected(false));

    return () => {
      cancelled = true;
    };
  }, [status]);

  const login = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/spotify/login");
      const data = await res.json();
      if (!res.ok || !data.authUrl) throw new Error(data.error ?? "login failed");
      window.location.assign(data.authUrl); // leave the app: keep `busy` while navigating
    } catch {
      setError("Could not start the Spotify login. Is the server running?");
      setBusy(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/spotify/logout", { method: "POST" });
      if (!res.ok) throw new Error("logout failed");
      setConnected(null);
      await signOut({ redirect: false }); // refresh the client-side session state
      toast.success("Spotify disconnected");
    } catch {
      setError("Could not disconnect. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const isAuthenticated = status === "authenticated";
  const isConnected = isAuthenticated && connected === true;
  const loading = status === "loading" || (isAuthenticated && connected === null) || busy;

  return { session, isConnected, loading, busy, error, login, logout };
}
