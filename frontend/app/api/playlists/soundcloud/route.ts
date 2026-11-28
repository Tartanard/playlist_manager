import { NextResponse, type NextRequest } from "next/server";
import { proxy, proxyGet } from "@/lib/bff";

/** GET /api/playlists/soundcloud[?refresh=true] — SoundCloud likes and playlists of the logged-in user */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/playlists/soundcloud", ["refresh"]);
}

/**
 * POST /api/playlists/soundcloud { url } — remember a profile link or a playlist link.
 * Only JSON is accepted: another site cannot send it with our cookie without a CORS preflight.
 */
export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "JSON body expected", code: "invalid_request" }, { status: 415 });
  }
  const { url } = ((await request.json().catch(() => null)) ?? {}) as { url?: unknown };
  return proxy(request, "/api/playlists/soundcloud", { method: "POST", body: { url } });
}
