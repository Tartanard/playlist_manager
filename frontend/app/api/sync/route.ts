import type { NextRequest } from "next/server";
import { proxyGet } from "@/lib/bff";

/** GET /api/sync: automatic sync of the playlists, and its last report for this account */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/sync");
}
