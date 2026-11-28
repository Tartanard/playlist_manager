import type { NextRequest } from "next/server";
import { proxyGet, proxyJsonPost } from "@/lib/bff";

/** GET /api/meta-playlists — meta-playlists of the logged-in user */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/meta-playlists");
}

/** POST /api/meta-playlists { name, description?, tracks? } */
export async function POST(request: NextRequest) {
  return proxyJsonPost(request, "/api/meta-playlists");
}
