import type { NextRequest } from "next/server";
import { proxy } from "@/lib/bff";

type Context = { params: Promise<{ id: string; platform: string; trackId: string }> };

/** DELETE /api/meta-playlists/:id/tracks/:platform/:trackId */
export async function DELETE(request: NextRequest, { params }: Context) {
  const { id, platform, trackId } = await params;
  const path = [id, "tracks", platform, trackId].map(encodeURIComponent).join("/");
  return proxy(request, `/api/meta-playlists/${path}`, { method: "DELETE" });
}
