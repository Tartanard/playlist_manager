import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { backendFetch } from "@/lib/backend";
import { getAuthSecret } from "@/lib/auth";

/**
 * Forward a request from the browser to the backend on behalf of the logged-in user:
 * the session gives the user id (sent as x-user-id), the backend status and body are passed through.
 */
export async function proxy(
  request: NextRequest,
  path: string,
  { method = "GET", body, allowedQuery = [] }: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; allowedQuery?: string[] } = {},
) {
  const token = await getToken({ req: request, secret: getAuthSecret() });
  if (!token?.id) {
    return NextResponse.json({ error: "Not logged in", code: "not_authenticated" }, { status: 401 });
  }

  const query: Record<string, string> = {};
  for (const key of allowedQuery) {
    const value = request.nextUrl.searchParams.get(key);
    if (value !== null) query[key] = value;
  }

  const result = await backendFetch(path, { method, body, userId: token.id, query });
  const data = result.data as Record<string, unknown>;
  // Never forward the stack trace the backend adds in development
  delete data.stack;

  const response = NextResponse.json(data, { status: result.status });
  if (typeof data.retryAfter === "number") response.headers.set("Retry-After", String(data.retryAfter));
  return response;
}

/**
 * Forward a JSON body. Only JSON is accepted: another site cannot send it with our cookie
 * without a CORS preflight.
 */
export async function proxyJson(request: NextRequest, path: string, method: "POST" | "PUT" = "POST") {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "JSON body expected", code: "invalid_request" }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null);
  return proxy(request, path, { method, body: body ?? {} });
}

export function proxyGet(request: NextRequest, path: string, allowedQuery: string[] = []) {
  return proxy(request, path, { allowedQuery });
}
