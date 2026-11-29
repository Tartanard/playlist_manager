import type { NextRequest } from "next/server";
import { proxyGet, proxyJson } from "@/lib/bff";

/** GET /api/downloads — download folder and jobs of the logged-in user */
export async function GET(request: NextRequest) {
  return proxyGet(request, "/api/downloads");
}

/** POST /api/downloads { url, format, playlist? } — queue a download */
export async function POST(request: NextRequest) {
  return proxyJson(request, "/api/downloads");
}
