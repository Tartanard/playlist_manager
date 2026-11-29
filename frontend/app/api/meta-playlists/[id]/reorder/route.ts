import type { NextRequest } from "next/server";
import { proxyJson } from "@/lib/bff";

/** PUT /api/meta-playlists/:id/reorder { platform, id, position } */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyJson(request, `/api/meta-playlists/${encodeURIComponent(id)}/reorder`, "PUT");
}
