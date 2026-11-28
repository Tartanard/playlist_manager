import type { NextRequest } from "next/server";
import { proxyJsonPost } from "@/lib/bff";

/** POST /api/meta-playlists/:id/tracks { tracks } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyJsonPost(request, `/api/meta-playlists/${encodeURIComponent(id)}/tracks`);
}
