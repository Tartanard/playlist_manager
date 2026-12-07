import "server-only";

/**
 * Server-side helper to call the Express backend from Next.js route handlers (BFF).
 * The browser never sees INTERNAL_API_SECRET nor talks to these backend routes directly.
 */
const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000";

export type BackendResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; data: { error?: string; code?: string } };

export async function backendFetch<T = unknown>(
  path: string,
  options: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; userId?: string; query?: Record<string, string>; body?: unknown } = {},
): Promise<BackendResult<T>> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    return { ok: false, status: 500, data: { error: "INTERNAL_API_SECRET is not set", code: "not_configured" } };
  }

  const url = new URL(path, BACKEND_URL);
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);

  const headers: Record<string, string> = { "x-internal-secret": secret };
  if (options.userId) headers["x-user-id"] = options.userId;

  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  if (body) headers["Content-Type"] = "application/json";

  try {
    const response = await fetch(url, { method: options.method ?? "GET", headers, body, cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data } as BackendResult<T>;
  } catch {
    return { ok: false, status: 502, data: { error: "Backend unreachable", code: "backend_unreachable" } };
  }
}

/**
 * Same, for a file: the body is not read, so that it can be streamed to the browser.
 * null when the backend cannot be called.
 */
export async function backendStream(
  path: string,
  { userId, query = {}, range, signal }: { userId: string; query?: Record<string, string>; range?: string | null; signal?: AbortSignal },
): Promise<Response | null> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return null;

  const url = new URL(path, BACKEND_URL);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  const headers: Record<string, string> = { "x-internal-secret": secret, "x-user-id": userId };
  if (range) headers.Range = range;

  try {
    return await fetch(url, { headers, signal, cache: "no-store" });
  } catch {
    return null;
  }
}
