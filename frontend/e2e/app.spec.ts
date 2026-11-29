import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]", { hasText: text });
const rows = (page: Page) => page.locator("main ol > li");

async function createMeta(page: Page, name: string) {
  await page.goto("/meta/create");
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("button", { name: /Add the playlist Été/ }).click();
  await page.getByRole("button", { name: "Add the playlist Road trip" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("a visitor without session is sent to the home page", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Connect Spotify" })).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("dashboard, search without accents and playlist detail", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: "Road trip" })).toBeVisible();
  await expect(page.getByText("Tracks not accessible")).toBeVisible();

  await page.getByRole("searchbox", { name: /Search playlists/ }).fill("eclipse zoe");
  await expect(page.getByRole("link", { name: "Éclipse" })).toBeVisible();

  await page.getByRole("searchbox", { name: /Search playlists/ }).fill("");
  await page.getByRole("link", { name: "Road trip" }).click();
  await expect(page.getByRole("link", { name: "Road song 1", exact: true })).toBeVisible();
});

test("create, edit, reorder and delete a meta playlist", async ({ page }) => {
  await createMeta(page, "Holidays");
  await expect(toast(page, "Set created")).toBeVisible();
  // 3 + 120 tracks, one of them in both playlists
  await expect(page.getByText("Set · 122 tracks")).toBeVisible();

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Summer");
  await page.getByRole("button", { name: "Save name and description" }).click();
  await expect(toast(page, "Changes saved")).toBeVisible();

  await page.getByRole("button", { name: "Remove Marée haute" }).click();
  await expect(toast(page, "“Marée haute” removed")).toBeVisible();
  await expect(page.getByRole("heading", { name: "121 tracks" })).toBeVisible();

  // keyboard drag: first track one place down
  const saved = page.waitForResponse((r) => r.url().endsWith("/reorder") && r.ok());
  await page.getByRole("button", { name: "Move Éclipse", exact: true }).focus();
  for (const key of ["Space", "ArrowDown", "Space"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200); // dnd-kit measures between the keys
  }
  await saved;
  await page.reload();
  await expect(rows(page).first()).toContainText("Road song 1");
  await expect(rows(page).nth(1)).toContainText("Éclipse");

  await page.getByRole("button", { name: "Delete playlist" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(toast(page, "Set deleted")).toBeVisible();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByRole("link", { name: "Summer" })).toHaveCount(0);
});

test("a refused change is shown at once, then undone", async ({ page }) => {
  await createMeta(page, "Rollback");
  await page.getByRole("link", { name: "Edit" }).click();
  await page.route("**/api/meta-playlists/*/tracks/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({ status: 500, json: {} });
  });
  await page.getByRole("button", { name: "Remove Éclipse" }).click();
  await expect(page.getByRole("heading", { name: "121 tracks" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Could not remove this track." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "122 tracks" })).toBeVisible();
});

test("the chosen theme is applied and kept after a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/dashboard");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByRole("combobox", { name: "Theme" }).selectOption("light");
  await expect(html).toHaveAttribute("data-theme", "light");

  await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");

  // back to the device setting, followed live
  await page.getByRole("combobox", { name: "Theme" }).selectOption("system");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("dark by default, and the sidebar leads to the sets and the sources", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await createMeta(page, "Club night");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("link", { name: "Sources" }).click();
  await expect(page.getByRole("heading", { name: "Sources" })).toBeVisible();
  await page.getByRole("navigation", { name: "Sets" }).getByRole("link", { name: /Club night/ }).click();
  await expect(page.getByRole("heading", { name: "Club night" })).toBeVisible();
});

test("unknown address", async ({ page }) => {
  await page.goto("/nothing-here");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("no page scrolls sideways", async ({ page }, testInfo) => {
    await createMeta(page, "A meta playlist with a rather long name for a phone");
    const meta = new URL(page.url()).pathname;
    const pages = ["/", "/dashboard", "/sources", "/downloads", "/playlists/road", "/playlists/ete", "/meta/create", meta, `${meta}/edit`];
    for (const [i, url] of pages.entries()) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: testInfo.outputPath(`phone-${i}.png`) });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, url).toBeLessThanOrEqual(0);
    }
  });
});
