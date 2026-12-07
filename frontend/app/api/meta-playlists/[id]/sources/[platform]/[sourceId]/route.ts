import type { NextRequest } from "next/server";
import { proxy } from "@/lib/bff";

type Context = { params: Promise<{ id: string; platform: string; sourceId: string }> };

/** DELETE /api/meta-playlists/:id/sources/:platform/:sourceId (its tracks stay in the set) */
export async function DELETE(request: NextRequest, { params }: Context) {
  const { id, platform, sourceId } = await params;
  const path = [id, "sources", platform, sourceId].map(encodeURIComponent).join("/");
  return proxy(request, `/api/meta-playlists/${path}`, { method: "DELETE" });
}
