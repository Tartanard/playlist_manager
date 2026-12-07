import { test as base, expect } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { E2E_APP_URL, E2E_SECRET } from "./env";

type Sets = { playlists: { id: string }[] };

/** A page already logged in as the seeded account, which also fails on any error of the page.
 *  The sets made by a test are deleted after it: a set follows its sources, so a refresh in a later test
 *  would download their tracks and change what that test sees. */
export const test = base.extend({
  page: async ({ page, context }, provide) => {
    const token = await encode({ token: { id: "1", sub: "1", name: "E2E" }, secret: E2E_SECRET });
    await context.addCookies([{ name: "next-auth.session-token", value: token, url: E2E_APP_URL }]);
    const sets = async () => ((await (await context.request.get("/api/meta-playlists")).json()) as Sets).playlists;
    const before = new Set((await sets()).map((set) => set.id));
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await provide(page);
    await context.addCookies([{ name: "next-auth.session-token", value: token, url: E2E_APP_URL }]);
    for (const { id } of await sets()) if (!before.has(id)) await context.request.delete(`/api/meta-playlists/${id}`);
    expect(errors).toEqual([]);
  },
});

export { expect };
