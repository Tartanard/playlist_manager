import type { NextRequest } from "next/server";
import { proxy } from "@/lib/bff";

type Context = { params: Promise<{ id: string }> };

/** POST /api/meta-playlists/:id/refresh — read the source playlists again, then download the missing tracks */
export async function POST(request: NextRequest, context: Context) {
  const { id } = await context.params;
  return proxy(request, `/api/meta-playlists/${encodeURIComponent(id)}/refresh`, { method: "POST" });
}
