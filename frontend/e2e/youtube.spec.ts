import { readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "./fixtures";

// the DOWNLOAD_DIR of playwright.config.ts; yt-dlp is a fake (backend/tests/helpers/fake-ytdlp.js)
const folderPath = path.join(tmpdir(), "playlist-finder-e2e-downloads");
const files = () => {
  try {
    return readdirSync(folderPath);
  } catch {
    return [];
  }
};

test("the tracks of a set are found on YouTube, downloaded and marked", async ({ page }) => {
  const before = new Set(files());
  let setPath: string | null = null;
  try {
    await page.goto("/meta/create");
    await page.getByRole("textbox", { name: "Name" }).fill("From YouTube");
    await page.getByRole("button", { name: /Add the playlist Été/ }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("heading", { name: "From YouTube" })).toBeVisible();
    setPath = new URL(page.url()).pathname;

    const main = page.getByRole("main");
    const panel = main.getByRole("region", { name: "YouTube" });
    await expect(panel.getByText(/Finds each Spotify and SoundCloud track/)).toBeVisible();
    await panel.getByRole("button", { name: "Download from YouTube" }).click();

    await expect(panel.getByText("3 downloaded · 0 already there · 0 skipped · 0 failed")).toBeVisible({ timeout: 15000 });
    await expect(panel.getByRole("button", { name: "Download from YouTube" })).toBeVisible();
    const marks = main.getByRole("link", { name: /^Downloaded: From YouTube\/Fake song .*\.m4a\. Open the YouTube video$/ });
    await expect(marks).toHaveCount(3);
    await expect(marks.first()).toHaveAttribute("href", /^https:\/\/www\.youtube\.com\/watch\?v=.{11}$/);
    // in a folder named after the set
    expect(readdirSync(path.join(folderPath, "From YouTube"))).toHaveLength(3);

    // nothing is downloaded twice
    await panel.getByRole("button", { name: "Download from YouTube" }).click();
    await expect(panel.getByText("0 downloaded · 3 already there · 0 skipped · 0 failed")).toBeVisible();

    // the marks are also in the editor, and stay after a reload
    await page.goto(`${setPath}/edit`);
    await expect(page.getByRole("main").getByRole("link", { name: /^Downloaded: / })).toHaveCount(3);
  } finally {
    for (const name of files()) if (!before.has(name)) rmSync(path.join(folderPath, name), { force: true, recursive: true });
    if (setPath) await page.request.delete(`/api${setPath.replace("/meta/", "/meta-playlists/")}`);
  }
});
