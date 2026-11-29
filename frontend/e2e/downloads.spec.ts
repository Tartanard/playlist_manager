import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// yt-dlp is a fake (backend/tests/helpers/fake-ytdlp.js): "failfailfai" fails, "slowslowslo" hangs
const video = (id: string) => `https://www.youtube.com/watch?v=${id}`;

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
  await expect(done.getByRole("list", { name: "Files" }).getByRole("listitem")).toContainText(/\.m4a$/);

  const folder = page.getByRole("list", { name: "Files in the folder" });
  const saved = folder.getByText("Fake song abcdefghijk [abcdefghijk].m4a");
  await expect(saved).toBeVisible();

  await done.getByRole("button", { name: /^Remove/ }).click();
  await expect(done).toHaveCount(0);
  // the file is read from the folder: it stays without its job
  await page.reload();
  await expect(saved).toBeVisible();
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
