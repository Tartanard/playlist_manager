import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Spotify requires 127.0.0.1 (not localhost) as redirect URI, so the app is opened on 127.0.0.1
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
