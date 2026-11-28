import type { NextRequest } from "next/server";
import { proxyGet } from "@/lib/bff";

/**
 * GET /api/playlists/search?q=[&platform=]
 * Search in the cached playlists and tracks of the logged-in user.
 */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/playlists/search", ["q", "platform"]);
}
