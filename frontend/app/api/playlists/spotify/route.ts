import type { NextRequest } from "next/server";
import { proxyGet } from "@/lib/bff";

/**
 * GET /api/playlists/spotify[?refresh=true]
 * Spotify playlists of the logged-in user (from the backend cache; refresh=true re-syncs).
 */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/playlists/spotify", ["refresh"]);
}
