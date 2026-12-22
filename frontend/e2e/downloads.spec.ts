import type { Page } from "@playwright/test";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "./fixtures";

// yt-dlp is a fake (backend/tests/helpers/fake-ytdlp.js): "failfailfai" fails, "slowslowslo" hangs
const video = (id: string) => `https://www.youtube.com/watch?v=${id}`;
// the DOWNLOAD_DIR of playwright.config.ts
const folderPath = path.join(tmpdir(), "playlist-finder-e2e-downloads");

const job = (page: Page, id: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: new RegExp(id) }) });
const link = (page: Page) => page.getByRole("textbox", { name: "YouTube link" });
const submit = (page: Page) => page.getByRole("button", { name: "Download", exact: true });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function download(page: Page, url: string) {
  await link(page).fill(url);
  await submit(page).click();
}

test("the sidebar leads to the downloads", async ({ page }) => {
  await page.goto("/dashboard");
  const entry = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Downloads" });
  await entry.click();
  await expect(page.getByRole("heading", { name: "Downloads", level: 1 })).toBeVisible();
  await expect(entry).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Files are saved in")).toContainText("playlist-finder-e2e-downloads");
});

test("a successful download shows its file, and can be removed from the list", async ({ page }) => {
  await page.goto("/downloads");
  await expect(page.getByRole("radio", { name: "m4a (no re-encoding)" })).toBeChecked();
  const whole = page.getByRole("checkbox", { name: "Download the whole playlist" });
  await link(page).fill(video("abcdefghijk"));
  await expect(whole).toBeDisabled();
  await link(page).fill(`${video("abcdefghijk")}&list=PLabcdefghij`);
  await expect(whole).toBeEnabled();

  await download(page, video("abcdefghijk"));
  await expect(link(page)).toHaveValue("");
  const done = job(page, "abcdefghijk");
  await expect(done.getByText("Done", { exact: true })).toBeVisible();
  await expect(done.getByRole("heading", { name: "Fake song abcdefghijk" })).toBeVisible();
  await expect(done.getByText("From YouTube: AAC 130 kb/s")).toBeVisible();
  await expect(done.getByRole("list", { name: "Files" }).getByRole("listitem")).toContainText(/\.m4a$/);

  const folder = page.getByRole("list", { name: "Files in the folder" });
  const saved = folder.getByText("Fake song abcdefghijk.m4a", { exact: true });
  await expect(saved).toBeVisible();

  await done.getByRole("button", { name: /^Remove/ }).click();
  await expect(done).toHaveCount(0);
  // the file is read from the folder: it stays without its job
  await page.reload();
  await expect(saved).toBeVisible();
});

test("a playlist link says that the whole playlist is downloaded", async ({ page }) => {
  await page.goto("/downloads");
  const whole = page.getByRole("checkbox", { name: "Download the whole playlist" });
  await link(page).fill("https://www.youtube.com/playlist?list=PLabcdefghij");
  await expect(whole).toBeChecked();
  await expect(whole).toBeDisabled();
  await expect(page.getByText("all its videos will be downloaded")).toBeVisible();
  await link(page).fill(`${video("abcdefghijk")}&list=PLabcdefghij`);
  await expect(whole).not.toBeChecked();
  await expect(whole).toBeEnabled();
});

test("a playlist is downloaded into a folder named after it, which can be selected at once", async ({ page }) => {
  const name = "Fake playlist PLfolderabc";
  const folder = path.join(folderPath, name);
  rmSync(folder, { recursive: true, force: true });
  try {
    await page.goto("/downloads");
    await download(page, "https://www.youtube.com/playlist?list=PLfolderabc");
    // the card has the title of the playlist
    await expect(job(page, name).getByText("Done", { exact: true })).toBeVisible();

    const files = page.getByRole("list", { name: `Folder ${name}` });
    await expect(files.getByRole("listitem")).toHaveCount(2);
    await expect(files.getByText("Fake song playlist001.m4a", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: `Select the folder ${name}` }).check();
    await expect(page.getByRole("checkbox", { name: `Select ${name}/Fake song playlist002.m4a` })).toBeChecked();
    await expect(page.getByRole("button", { name: "Add to a set (2)" })).toBeEnabled();

    const audio = await page.request.get(`/api/downloads/file?name=${encodeURIComponent(`${name}/Fake song playlist001.m4a`)}`);
    expect(audio.status()).toBe(200);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});


/** Ten seconds of a real sound (WAV, which Chromium reads whatever the extension says). */
function tone() {
  const rate = 8000;
  const data = Buffer.alloc(rate * 10 * 2);
  for (let i = 0; i < rate * 10; i++) data.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test("a file of the folder can be played, moved in and paused; a missing one says so", async ({ page }) => {
  mkdirSync(folderPath, { recursive: true });
  const [first, second, gone] = ["Tone été #1.mp3", "Tone & 2.mp3", "Tone gone.mp3"];
  for (const name of [first, second, gone]) writeFileSync(path.join(folderPath, name), tone());
  try {
    await page.goto("/downloads");
    const player = page.getByLabel("Player");
    const time = () => player.evaluate((a: HTMLAudioElement) => a.currentTime);
    await expect(player).toBeHidden();

    await page.getByRole("button", { name: `Play ${first}` }).click();
    await expect(page.getByRole("button", { name: `Pause ${first}` })).toBeVisible();
    await expect.poll(time).toBeGreaterThan(0);

    await player.evaluate((a: HTMLAudioElement) => {
      a.currentTime = 7;
    });
    await expect.poll(time).toBeGreaterThan(7);

    // one sound at a time
    await page.getByRole("button", { name: `Play ${second}` }).click();
    await expect(page.getByRole("button", { name: `Pause ${second}` })).toBeVisible();
    await expect(page.getByRole("button", { name: `Play ${first}` })).toBeVisible();
    await page.getByRole("button", { name: `Pause ${second}` }).click();
    await expect(page.getByRole("button", { name: `Play ${second}` })).toBeVisible();
    expect(await player.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);

    rmSync(path.join(folderPath, gone));
    await page.getByRole("button", { name: `Play ${gone}` }).click();
    await expect(page.getByRole("alert").filter({ hasText: "cannot be played" })).toBeVisible();
  } finally {
    for (const name of [first, second, gone]) rmSync(path.join(folderPath, name), { force: true });
  }
});

test("an invalid link shows an error", async ({ page }) => {
  await page.goto("/downloads");
  await download(page, "https://example.com/not-a-video");
  await expect(page.locator("main").getByRole("alert")).toContainText(/\S/);
  await expect(link(page)).toHaveValue("https://example.com/not-a-video");
  await expect(page.getByRole("heading", { name: /example\.com/ })).toHaveCount(0);
});

test("a failed download shows why", async ({ page }) => {
  await page.goto("/downloads");
  await download(page, video("failfailfai"));
  const failed = job(page, "failfailfai");
  await expect(failed.getByText("Failed", { exact: true })).toBeVisible();
  await expect(failed.locator("p")).toContainText(/\S/);
  await expect(failed.getByRole("button", { name: /^Remove/ })).toBeVisible();
});

test("a slow download is followed through a failed poll, then cancelled", async ({ page }) => {
  await page.goto("/downloads");
  await download(page, video("slowslowslo"));
  const slow = job(page, "slowslowslo");
  await expect(slow.getByRole("progressbar", { name: /Progress of/ })).toBeVisible();

  // a failed read says so and keeps the list; the next one that answers clears the message
  await page.route("**/api/downloads", (route) => route.fulfill({ status: 500, json: {} }));
  const alert = page.getByRole("alert").filter({ hasText: "Could not load your downloads." });
  await expect(alert).toBeVisible();
  await expect(slow).toBeVisible();
  await page.unroute("**/api/downloads");
  await expect(alert).toHaveCount(0, { timeout: 10_000 });

  await slow.getByRole("button", { name: /^Cancel/ }).click();
  await expect(slow.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(slow.getByRole("progressbar")).toHaveCount(0);

  // nothing left to follow: no more reads
  let reads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/downloads") reads++;
  });
  await page.waitForTimeout(2500);
  expect(reads).toBe(0);

  await slow.getByRole("button", { name: /^Remove/ }).click();
  await expect(slow).toHaveCount(0);
});

test("without a download folder, the form is disabled and says what to set", async ({ page }) => {
  await page.route("**/api/downloads", (route) => route.fulfill({ json: { enabled: false, directory: null, jobs: [], files: [] } }));
  await page.goto("/downloads");
  await expect(page.getByRole("status").filter({ hasText: "DOWNLOAD_DIR" })).toContainText("backend/.env");
  await expect(link(page)).toBeDisabled();
  await expect(submit(page)).toBeDisabled();
});

test("says whether the cookies of the YouTube account can be used", async ({ page }) => {
  let youtubeAccount = "ready";
  await page.route("**/api/downloads", (route) =>
    route.fulfill({ json: { enabled: true, directory: "/music", youtubeAccount, jobs: [], files: [] } }),
  );
  await page.goto("/downloads");
  await expect(page.getByText("YouTube account connected")).toBeVisible();
  youtubeAccount = "invalid";
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "export it again" })).toContainText("standard quality");
  await expect(link(page)).toBeEnabled();
});

test("long links and file names do not make a phone scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const long = "a".repeat(120);
  const base = { format: "m4a", playlist: true, createdAt: new Date().toISOString(), finishedAt: null };
  await page.route("**/api/downloads", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        directory: `/home/${long}/music`,
        jobs: [
          { ...base, id: "1", url: video(long), status: "running", progress: 42.4, title: null, itemIndex: 2, itemCount: 5, files: [], error: null },
          { ...base, id: "2", url: video("b"), status: "done", progress: 100, title: long, itemIndex: 5, itemCount: 5, files: [`${long}.m4a`], error: long },
        ],
        files: [{ name: `${long}.m4a`, size: 5_530_009, modifiedAt: new Date().toISOString() }],
      },
    }),
  );
  await page.goto("/downloads");
  await expect(page.getByText("Item 2 of 5")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "42");
  for (const theme of ["dark", "light"]) {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("combobox", { name: "Theme" }).selectOption(theme);
    await page.getByRole("button", { name: "Menu" }).click();
    expect(await overflow(page), theme).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`downloads-${theme}.png`), fullPage: true });
  }
});

test("downloaded files are added to a new set, then to an existing one; a missing file stays, marked", async ({ page }) => {
  mkdirSync(folderPath, { recursive: true });
  const [kept, moved, gone] = ["Set song [setsong0001].mp3", "Set other.mp3", "Set gone.mp3"];
  writeFileSync(path.join(folderPath, kept), "kept");
  writeFileSync(path.join(folderPath, moved), "moved");
  writeFileSync(path.join(folderPath, gone), "gone");
  const files = [kept, moved, gone, "Set renamed.mp3"];
  let setPath: string | null = null;
  try {
    await page.goto("/downloads");
    const add = page.getByRole("button", { name: /^Add to a set/ });
    await expect(add).toBeDisabled();
    await page.getByRole("checkbox", { name: `Select ${kept}` }).check();
    await page.getByRole("checkbox", { name: `Select ${moved}` }).check();
    await add.click();

    const dialog = page.getByRole("dialog", { name: "Add 2 files to a set" });
    await dialog.getByRole("radio", { name: "A new set" }).check();
    await dialog.getByRole("textbox", { name: "Name of the new set" }).fill("Downloaded mix");
    await dialog.getByRole("button", { name: "Create the set" }).click();
    await expect(dialog).toBeHidden();
    const created = page.locator("[data-sonner-toast]", { hasText: "Set “Downloaded mix” created with 2 tracks." });
    await created.getByRole("button", { name: "Open" }).click();
    await expect(page.getByRole("heading", { name: "Downloaded mix" })).toBeVisible();
    setPath = new URL(page.url()).pathname;

    // the title of a download, without its video id, links to the video
    await expect(page.getByRole("link", { name: "Set song", exact: true })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=setsong0001",
    );
    // Next.js keeps the page left, hidden: only the shown one is searched
    const main = page.getByRole("main");
    await expect(main.getByText(kept, { exact: true })).toBeVisible();
    await expect(main.getByText("Local file")).toHaveCount(2);

    // a renamed file is found under its new name; a removed one stays, marked
    await page.goto("/downloads");
    await page.getByRole("checkbox", { name: `Select ${moved}` }).check();
    await page.getByRole("checkbox", { name: `Select ${gone}` }).check();
    await add.click();
    const again = page.getByRole("dialog", { name: "Add 2 files to a set" });
    await expect(again.getByRole("combobox", { name: "Set" })).toHaveValue(setPath.split("/").pop()!);
    await again.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator("[data-sonner-toast]", { hasText: "“Downloaded mix”: 1 track added, 1 already there and skipped." })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: `Select ${moved}` })).not.toBeChecked();

    renameSync(path.join(folderPath, moved), path.join(folderPath, "Set renamed.mp3"));
    rmSync(path.join(folderPath, gone));
    await page.goto(setPath);
    await expect(main.getByText("Set · 3 tracks")).toBeVisible();
    await expect(main.getByText("Set renamed.mp3", { exact: true })).toBeVisible();
    await expect(main.getByText(`File not found: ${gone}`)).toBeVisible();
    await expect(main.getByText("Not found", { exact: true })).toHaveCount(1);

    // and in the editor too, where it can be removed
    await page.goto(`${setPath}/edit`);
    await expect(main.getByText("Not found", { exact: true })).toHaveCount(1);
    await main.getByRole("button", { name: "Remove Set gone" }).click();
    await expect(main.getByRole("heading", { name: "2 tracks" })).toBeVisible();
  } finally {
    for (const name of files) rmSync(path.join(folderPath, name), { force: true });
    if (setPath) await page.request.delete(`/api${setPath.replace("/meta/", "/meta-playlists/")}`);
  }
});
