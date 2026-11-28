import { NextResponse, connection } from "next/server";
import { backendFetch } from "@/lib/backend";
import { SPOTIFY_STATE_COOKIE } from "@/lib/auth";

/**
 * GET /api/auth/spotify/login
 * Asks the backend for a Spotify authorization URL (state + PKCE) and returns it to the client.
 * The state is also stored in an httpOnly cookie, so that the callback can check that the browser
 * finishing the flow is the one that started it (protects against login CSRF).
 */
export async function GET() {
  await connection(); // always run at request time: never prerender (it starts a new OAuth flow)
  const result = await backendFetch<{ authUrl: string; state: string }>("/api/auth/spotify/login");

  if (!result.ok) {
    console.error("[BFF] Spotify login failed:", result.status, result.data);
    return NextResponse.json(
      { error: "Could not start the Spotify login", code: result.data.code ?? "login_failed" },
      { status: 502 },
    );
  }

  const response = NextResponse.json({ authUrl: result.data.authUrl });
  response.cookies.set(SPOTIFY_STATE_COOKIE, result.data.state, {
    httpOnly: true,
    sameSite: "lax", // must be sent on the top-level redirect coming back from Spotify
    secure: (process.env.NEXTAUTH_URL ?? "").startsWith("https://"),
    path: "/api/auth/spotify",
    maxAge: 10 * 60,
  });
  return response;
}
