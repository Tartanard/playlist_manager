import type { NextRequest } from "next/server";
import { proxy } from "@/lib/bff";

type Context = { params: Promise<{ id: string }> };

/** DELETE /api/downloads/:id — cancel an unfinished job, or remove a finished one from the list */
export async function DELETE(request: NextRequest, { params }: Context) {
  return proxy(request, `/api/downloads/${encodeURIComponent((await params).id)}`, { method: "DELETE" });
}
