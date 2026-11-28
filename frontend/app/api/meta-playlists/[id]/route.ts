import type { NextRequest } from "next/server";
import { proxyGet } from "@/lib/bff";

/** GET /api/meta-playlists/:id */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyGet(request, `/api/meta-playlists/${encodeURIComponent(id)}`);
}
