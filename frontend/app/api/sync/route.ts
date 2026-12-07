import type { NextRequest } from "next/server";
import { proxy, proxyGet } from "@/lib/bff";

/** GET /api/sync: automatic sync of the playlists, and its last report for this account */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/sync");
}

/** POST /api/sync: sync this account now, in the background (GET tells when it is over) */
export async function POST(request: NextRequest) {
  return proxy(request, "/api/sync", { method: "POST" });
}
