import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { backendFetch, backendStream } from "@/lib/backend";
import { getAuthSecret } from "@/lib/auth";

const notLoggedIn = () => NextResponse.json({ error: "Not logged in", code: "not_authenticated" }, { status: 401 });

function pickQuery(request: NextRequest, allowed: string[]) {
  const query: Record<string, string> = {};
  for (const key of allowed) {
    const value = request.nextUrl.searchParams.get(key);
    if (value !== null) query[key] = value;
  }
  return query;
}

/**
 * Forward a request from the browser to the backend on behalf of the logged-in user:
 * the session gives the user id (sent as x-user-id), the backend status and body are passed through.
 */
export async function proxy(
  request: NextRequest,
  path: string,
  { method = "GET", body, allowedQuery = [] }: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; allowedQuery?: string[] } = {},
) {
  const token = await getToken({ req: request, secret: getAuthSecret() });
  if (!token?.id) return notLoggedIn();
  const query = pickQuery(request, allowedQuery);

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
export async function proxyJson(request: NextRequest, path: string, method: "POST" | "PUT" | "PATCH" = "POST") {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "JSON body expected", code: "invalid_request" }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null);
  return proxy(request, path, { method, body: body ?? {} });
}

export function proxyGet(request: NextRequest, path: string, allowedQuery: string[] = []) {
  return proxy(request, path, { allowedQuery });
}

const FILE_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "last-modified"];

/** Stream a file of the backend to the logged-in user, with the Range the player asked for. */
export async function proxyFile(request: NextRequest, path: string, allowedQuery: string[] = []) {
  const token = await getToken({ req: request, secret: getAuthSecret() });
  if (!token?.id) return notLoggedIn();

  const upstream = await backendStream(path, {
    userId: token.id,
    query: pickQuery(request, allowedQuery),
    range: request.headers.get("range"),
    signal: request.signal,
  });
  if (!upstream) {
    return NextResponse.json({ error: "Backend unreachable", code: "backend_unreachable" }, { status: 502 });
  }

  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  for (const name of FILE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  if (!upstream.ok) {
    const data = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
    delete data.stack;
    headers.delete("content-type");
    headers.delete("content-length");
    return NextResponse.json(data, { status: upstream.status, headers });
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
