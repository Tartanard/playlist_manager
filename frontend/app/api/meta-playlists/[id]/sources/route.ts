import type { NextRequest } from "next/server";
import { proxyJson } from "@/lib/bff";

/** POST /api/meta-playlists/:id/sources { sources } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyJson(request, `/api/meta-playlists/${encodeURIComponent(id)}/sources`);
}
