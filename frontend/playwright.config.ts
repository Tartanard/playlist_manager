import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import path from "node:path";
import { E2E_APP_URL, E2E_CONTROL_URL, E2E_SECRET } from "./e2e/env";

/**
 * Browser tests on the whole application (production build), on its own ports and database,
 * without any call to Spotify (a fake stands for it) or SoundCloud. Run with: npm run test:e2e
 */
const BACKEND_PORT = 4100;
const shared = { INTERNAL_API_SECRET: "e2e-internal-secret" };

export default defineConfig({
  testDir: "./e2e",
  // one database: one test at a time
  workers: 1,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: E2E_APP_URL, trace: "retain-on-failure" },
  webServer: [
    {
      command: "node ../backend/tests/e2e/server.js",
      url: `http://127.0.0.1:${BACKEND_PORT}/health`,
      reuseExistingServer: false,
      env: {
        ...shared,
        NODE_ENV: "production",
        LOG_LEVEL: "warn",
        // the whole suite is one account in a few minutes, with the progress read every second
        RATE_LIMIT_API: "3000",
        PORT: String(BACKEND_PORT),
        E2E_CONTROL_PORT: String(new URL(E2E_CONTROL_URL).port),
        DB_PATH: path.join(tmpdir(), "playlist-finder-e2e.db"),
        ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
        SPOTIFY_CLIENT_ID: "e2e",
        SPOTIFY_CLIENT_SECRET: "e2e",
        SPOTIFY_REDIRECT_URI: `${E2E_APP_URL}/api/auth/spotify/callback`,
        // downloads go to a temporary folder, and a fake stands for yt-dlp
        DOWNLOAD_DIR: path.join(tmpdir(), "playlist-finder-e2e-downloads"),
        YTDLP_PATH: path.resolve(__dirname, "../backend/tests/helpers/fake-ytdlp.js"),
      },
    },
    {
      command: `npm run build && npx next start -p ${new URL(E2E_APP_URL).port}`,
      url: E2E_APP_URL,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        ...shared,
        NEXTAUTH_URL: E2E_APP_URL,
        NEXTAUTH_SECRET: E2E_SECRET,
        BACKEND_URL: `http://127.0.0.1:${BACKEND_PORT}`,
      },
    },
  ],
});
