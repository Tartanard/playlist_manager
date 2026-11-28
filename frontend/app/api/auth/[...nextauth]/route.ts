import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

// Serves /api/auth/session, /api/auth/csrf, /api/auth/signout, ...
// (the more specific /api/auth/spotify/* routes take precedence over this catch-all)
const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
