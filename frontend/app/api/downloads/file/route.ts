import type { NextRequest } from "next/server";
import { proxyFile } from "@/lib/bff";

/** GET /api/downloads/file?name=… — audio of one file of the download folder (Range supported) */
export async function GET(request: NextRequest) {
  return proxyFile(request, "/api/downloads/file", ["name"]);
}
