import type { Page } from "@playwright/test";
import { E2E_CONTROL_URL } from "./env";
import { expect, test } from "./fixtures";

/** Sprint 16: a set that follows its source playlists */

const rows = (page: Page) => page.locator("main ol > li");

test("a followed set gets the new tracks of its source after a Refresh", async ({ page, request }) => {
  await page.goto("/meta/create");
  await page.getByRole("textbox", { name: "Name" }).fill("Beach");
  await page.getByRole("button", { name: "Add the playlist Garden party" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Beach" })).toBeVisible();
  await expect(rows(page)).toHaveCount(2);

  // the source is remembered and followed by default; the switch turns it off and on again
  const sources = page.getByRole("region", { name: "Source playlists" });
  await expect(sources.getByRole("link", { name: "Garden party" })).toBeVisible();
  const follow = page.getByRole("switch", { name: "Follow the source playlists" });
  await expect(follow).toBeChecked();
  await expect(sources.getByText(/Last update:/)).toBeVisible();
  await follow.uncheck();
  await expect(follow).not.toBeChecked();
  await expect(sources.getByText("The set does not change when these playlists do.")).toBeVisible();
  await follow.check();
  await expect(follow).toBeChecked();

  // a track is added to the playlist on Spotify, then "Refresh Spotify"
  const added = await request.post(`${E2E_CONTROL_URL}/spotify/garden/tracks`, {
    data: { id: "g3", title: "Transat", artist: "Les Tondeuses" },
  });
  expect(added.status()).toBe(204);
  await page.goto("/dashboard");
  const synced = page.waitForResponse((r) => r.url().includes("/api/playlists/spotify?refresh=") && r.ok());
  await page.getByRole("button", { name: "Refresh Spotify" }).click();
  await synced;

  await page.getByRole("link", { name: "Beach" }).first().click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).last()).toContainText("Transat");

  // removing the source keeps its tracks
  await sources.getByRole("button", { name: "Stop using Garden party as a source" }).click();
  await expect(sources.getByText(/no known source playlist/)).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
});

test("the Sources page tells whether the automatic sync is on", async ({ page }) => {
  await page.goto("/sources");
  const panel = page.getByRole("region", { name: "Automatic sync" });
  await expect(panel.getByText(/SYNC_EVERY_MINUTES/)).toBeVisible();
});

test("Refresh now syncs the account at once", async ({ page }) => {
  await page.goto("/sources");
  const panel = page.getByRole("region", { name: "Automatic sync" });
  await panel.getByRole("button", { name: "Refresh now" }).click();
  await expect(panel.getByText(/Last run: .*\(Refresh now\)/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Refresh now" })).toBeEnabled();
});

test("Refresh on the page of a set downloads its missing tracks from YouTube", async ({ page }) => {
  await page.goto("/meta/create");
  await page.getByRole("textbox", { name: "Name" }).fill("Picnic");
  await page.getByRole("button", { name: "Add the playlist Garden party" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Picnic" })).toBeVisible();

  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /downloaded from YouTube/ })).toBeVisible();
  // each track gets its file (some may come from another set with the same tracks)
  await expect(rows(page).getByRole("link", { name: /^Downloaded:/ })).toHaveCount(await rows(page).count(), {
    timeout: 20_000,
  });
  await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
});
