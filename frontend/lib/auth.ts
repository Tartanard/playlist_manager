import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { encode } from "next-auth/jwt";
import type { NextResponse } from "next/server";

/** 30 days, in seconds */
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

/** NextAuth prefixes its cookie with __Secure- when the site is served over HTTPS. */
const useSecureCookies = (process.env.NEXTAUTH_URL ?? "").startsWith("https://");
export const SESSION_COOKIE_NAME = `${useSecureCookies ? "__Secure-" : ""}next-auth.session-token`;

/** Short-lived cookie binding the OAuth `state` to the browser that started the login. */
export const SPOTIFY_STATE_COOKIE = "spotify_oauth_state";

export function getAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set (see frontend/.env.example)");
  return secret;
}

/**
 * NextAuth configuration (JWT sessions, 30 days).
 *
 * Sessions are NOT created through a NextAuth sign-in form: the Spotify OAuth flow is driven by
 * our BFF routes (app/api/auth/spotify/*), and once the backend has verified the Spotify
 * authorization code, the callback route mints the session JWT itself (see createSessionCookie).
 *
 * The Credentials provider is kept (NextAuth needs a provider) but is deliberately DISABLED:
 * an email-only credentials login without any verification would let anyone sign in as any
 * email address.
 */
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Email",
      credentials: { email: { label: "Email", type: "email" } },
      async authorize() {
        return null; // disabled on purpose, see above
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE },
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.id = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user) session.user.id = token.id as string;
      return session;
    },
  },
};

/**
 * Create the NextAuth session cookie for a backend user (server-side only).
 * Must only be called after the backend confirmed the Spotify login.
 */
export async function createSessionCookie(
  response: NextResponse,
  user: { id: number; email: string; username: string | null },
) {
  const jwt = await encode({
    token: { id: String(user.id), sub: String(user.id), email: user.email, name: user.username },
    secret: getAuthSecret(),
    maxAge: SESSION_MAX_AGE,
  });

  response.cookies.set(SESSION_COOKIE_NAME, jwt, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookies,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookies,
    path: "/",
    maxAge: 0,
  });
}
