import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { backendFetch } from "@/lib/backend";
import { clearSessionCookie, getAuthSecret } from "@/lib/auth";

/**
 * POST /api/auth/spotify/logout
 * Deletes the Spotify tokens stored by the backend, then ends the NextAuth session.
 * If the backend cannot be reached the session is kept, so the user can retry
 * (otherwise tokens would stay in the database with no way for the user to remove them).
 */
export async function POST(request: NextRequest) {
  const token = await getToken({ req: request, secret: getAuthSecret() });

  if (token?.id) {
    const result = await backendFetch("/api/auth/spotify/logout", { method: "POST", userId: token.id });
    if (!result.ok) {
      return NextResponse.json({ error: "Could not disconnect, please retry" }, { status: 502 });
    }
  }

  const response = NextResponse.json({ success: true });
  clearSessionCookie(response);
  return response;
}
