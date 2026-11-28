import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { backendFetch } from "@/lib/backend";
import { getAuthSecret } from "@/lib/auth";

/**
 * GET /api/auth/spotify/status
 * { authenticated, connected, ... } for the current browser session.
 * The backend refreshes the Spotify access token on the way if it is about to expire.
 */
export async function GET(request: NextRequest) {
  const token = await getToken({ req: request, secret: getAuthSecret() });

  if (!token?.id) {
    return NextResponse.json({ authenticated: false, connected: false });
  }

  const result = await backendFetch<{ connected: boolean; expiresAt?: string }>(
    "/api/auth/spotify/status",
    { userId: token.id },
  );

  if (!result.ok) {
    return NextResponse.json(
      { authenticated: true, connected: false, error: "backend_error" },
      { status: 502 },
    );
  }

  return NextResponse.json({ authenticated: true, ...result.data });
}
