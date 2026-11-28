import type { NextRequest } from "next/server";
import { proxy } from "@/lib/bff";

/** DELETE /api/playlists/soundcloud/:id — forget a playlist link (:id = "profile" forgets the profile) */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxy(request, `/api/playlists/soundcloud/${encodeURIComponent(id)}`, { method: "DELETE" });
}
