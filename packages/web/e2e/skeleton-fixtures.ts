import type { Locator, Page } from "@playwright/test";
import { logIn, newUsername } from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";

/** Holds the requests for `url` until the returned function is called. */
export const hold = async (page: Page, url: string | RegExp): Promise<() => void> => {
    const release = Promise.withResolvers<void>();
    await page.route(url, async (route) => {
        await release.promise;
        await route.continue();
    });

    return release.resolve;
};

/** Signs in as a new account and leaves no saved Home to start from. */
export const freshViewer = async (page: Page): Promise<void> => {
    await logIn(page, newUsername("skeleton"));
    await forgetLaunch(page);
};

/** The placeholder rows in `scope`. */
export const rows = (scope: Page | Locator): Locator => scope.locator(".skeleton-rows__row");

/** The main column. */
export const main = (page: Page): Locator => page.getByRole("main");
