import type { NextRequest } from "next/server";
import { proxyGet } from "@/lib/bff";

/**
 * GET /api/playlists/spotify/:id/tracks[?refresh=true]
 * Tracks of one playlist of the logged-in user (the backend checks the playlist is theirs).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyGet(request, `/api/playlists/spotify/${encodeURIComponent(id)}/tracks`, ["refresh"]);
}
