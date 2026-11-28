import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { backendFetch } from "@/lib/backend";
import { getAuthSecret } from "@/lib/auth";

/**
 * Forward a GET from the browser to the backend on behalf of the logged-in user:
 * the session gives the user id (sent as x-user-id), the backend status and body are passed through.
 */
export async function proxyGet(request: NextRequest, path: string, allowedQuery: string[] = []) {
  const token = await getToken({ req: request, secret: getAuthSecret() });
  if (!token?.id) {
    return NextResponse.json({ error: "Not logged in", code: "not_authenticated" }, { status: 401 });
  }

  const query: Record<string, string> = {};
  for (const key of allowedQuery) {
    const value = request.nextUrl.searchParams.get(key);
    if (value !== null) query[key] = value;
  }

  const result = await backendFetch(path, { userId: token.id, query });
  const body = result.data as Record<string, unknown>;
  // Never forward the stack trace the backend adds in development
  delete body.stack;

  const response = NextResponse.json(body, { status: result.status });
  if (typeof body.retryAfter === "number") response.headers.set("Retry-After", String(body.retryAfter));
  return response;
}
