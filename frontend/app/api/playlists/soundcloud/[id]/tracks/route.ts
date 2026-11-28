import type { NextRequest } from "next/server";
import { proxyGet } from "@/lib/bff";

/** GET /api/playlists/soundcloud/:id/tracks[?refresh=true] */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyGet(request, `/api/playlists/soundcloud/${encodeURIComponent(id)}/tracks`, ["refresh"]);
}
