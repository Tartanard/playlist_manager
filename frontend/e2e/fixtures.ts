import { test as base, expect } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { E2E_APP_URL, E2E_SECRET } from "./env";

/** A page already logged in as the seeded account, which also fails on any error of the page. */
export const test = base.extend({
  page: async ({ page, context }, provide) => {
    const token = await encode({ token: { id: "1", sub: "1", name: "E2E" }, secret: E2E_SECRET });
    await context.addCookies([{ name: "next-auth.session-token", value: token, url: E2E_APP_URL }]);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await provide(page);
    expect(errors).toEqual([]);
  },
});

export { expect };
