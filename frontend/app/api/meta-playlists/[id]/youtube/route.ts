import type { NextRequest } from "next/server";
import { proxy, proxyGet, proxyJson } from "@/lib/bff";

type Context = { params: Promise<{ id: string }> };

const path = async ({ params }: Context) => `/api/meta-playlists/${encodeURIComponent((await params).id)}/youtube`;

/** GET /api/meta-playlists/:id/youtube — the last YouTube download of the set, or null */
export async function GET(request: NextRequest, context: Context) {
  return proxyGet(request, await path(context));
}

/** POST /api/meta-playlists/:id/youtube { format? } — find and download the tracks on YouTube */
export async function POST(request: NextRequest, context: Context) {
  return proxyJson(request, await path(context));
}

/** DELETE /api/meta-playlists/:id/youtube — cancel it */
export async function DELETE(request: NextRequest, context: Context) {
  return proxy(request, await path(context), { method: "DELETE" });
}
