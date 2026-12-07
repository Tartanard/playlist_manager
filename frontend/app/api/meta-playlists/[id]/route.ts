import type { NextRequest } from "next/server";
import { proxy, proxyGet, proxyJson } from "@/lib/bff";

type Context = { params: Promise<{ id: string }> };

const path = async ({ params }: Context) => `/api/meta-playlists/${encodeURIComponent((await params).id)}`;

/** GET /api/meta-playlists/:id */
export async function GET(request: NextRequest, context: Context) {
  return proxyGet(request, await path(context));
}

/** PUT /api/meta-playlists/:id { name, description? } */
export async function PUT(request: NextRequest, context: Context) {
  return proxyJson(request, await path(context), "PUT");
}

/** PATCH /api/meta-playlists/:id { followSources } */
export async function PATCH(request: NextRequest, context: Context) {
  return proxyJson(request, await path(context), "PATCH");
}

/** DELETE /api/meta-playlists/:id */
export async function DELETE(request: NextRequest, context: Context) {
  return proxy(request, await path(context), { method: "DELETE" });
}
