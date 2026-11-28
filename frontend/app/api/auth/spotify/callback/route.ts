import { NextResponse, type NextRequest } from "next/server";
import { backendFetch } from "@/lib/backend";
import { SPOTIFY_STATE_COOKIE, createSessionCookie } from "@/lib/auth";

type CallbackData = {
  user: { id: number; email: string; username: string | null };
};

/** Redirect into the app (home page by default), optionally with an error code the UI turns into a message. */
function redirectHome(error?: string, path = "/") {
  const base = process.env.NEXTAUTH_URL ?? "http://127.0.0.1:3001";
  const url = new URL(path, base);
  if (error) url.searchParams.set("auth_error", error);
  return NextResponse.redirect(url);
}

/**
 * GET /api/auth/spotify/callback?code=...&state=...
 * Spotify redirects the browser here. We check the state against the cookie set at login, let
 * the backend exchange the code and store the tokens, then create the NextAuth session.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const spotifyError = searchParams.get("error");

  const cookieState = request.cookies.get(SPOTIFY_STATE_COOKIE)?.value;

  // The browser must be the one that started the flow
  if (!state || !cookieState || state !== cookieState) {
    const response = redirectHome("invalid_state");
    response.cookies.delete(SPOTIFY_STATE_COOKIE);
    return response;
  }

  // Let the backend consume the state / code_verifier (also when Spotify returned an error)
  const query: Record<string, string> = { state };
  if (code) query.code = code;
  if (spotifyError) query.error = spotifyError;

  const result = await backendFetch<CallbackData>("/api/auth/spotify/callback", { query });

  if (!result.ok) {
    console.warn("[BFF] Spotify callback rejected:", result.status, result.data);
    const response = redirectHome(
      result.status === 502 ? "backend_unreachable" : (result.data.code ?? "callback_failed"),
    );
    response.cookies.delete(SPOTIFY_STATE_COOKIE);
    return response;
  }

  const response = redirectHome(undefined, "/dashboard");
  await createSessionCookie(response, result.data.user);
  response.cookies.delete(SPOTIFY_STATE_COOKIE);
  return response;
}
