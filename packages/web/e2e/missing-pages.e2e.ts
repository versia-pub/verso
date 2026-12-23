import type { Locator, Page } from "@playwright/test";
import { expect, finishLogin, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";

const phone = { width: 390, height: 844 };

const topBar = (page: Page): Locator => page.locator("header.top-bar");

test("an unknown address says so, with a way home", async ({ page }) => {
    await page.goto("/nothing-here");

    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Page not found" })).toBeAttached();
    await expect(main.getByText("There's nothing at this address.")).toBeVisible();
    await expect(page).toHaveTitle("Page not found - Verso");

    await main.getByRole("link", { name: "Back to Home" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(main.getByText("There's nothing at this address.")).toHaveCount(0);
});

test("an unknown settings section keeps the app's own nav", async ({ page }) => {
    await page.goto("/settings/nope");

    await expect(page.getByRole("main").getByText("There's nothing at this address."))
        .toBeVisible();
    await expect(page.getByRole("navigation", { name: "Settings" })).toHaveCount(0);
});

test.describe("a page whose code doesn't load", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource|dynamically imported module/] });

    test("offers to reload, which opens it", async ({ page }) => {
        await logIn(page, newUsername("missing"));
        const chunks = "**/_web/immutable/**";
        await page.route(chunks, (route) => route.abort());

        await page.getByRole("banner").getByRole("link", { name: "Bookmarks" }).click();

        const main = page.getByRole("main");
        await expect(main.getByText("Couldn't load the page").last()).toBeVisible();

        await page.unroute(chunks);
        await main.getByRole("button", { name: "Reload" }).click();
        await expect(page).toHaveTitle("Bookmarks - Verso");
    });
});

test.describe("a post only its author can see", () => {
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("looks missing to a visitor until they log in", async ({ page, browser }) => {
        const username = newUsername("missing");
        await logIn(page, username);
        const text = `for me ${crypto.randomUUID().slice(0, 8)}`;
        const { id } = await post(page, await tokenOf(page), text, { visibility: "direct" });
        const visitor = await (await browser.newContext()).newPage();

        await visitor.goto(`/@${username}/${id}`);

        const main = visitor.getByRole("main");
        await expect(main.getByRole("heading", { name: "Post not found" })).toBeAttached();
        await expect(main.getByText("It doesn't exist, or you need to log in to see it."))
            .toBeVisible();
        await expect(visitor).toHaveTitle("Post not found - Verso");
        await expect(main.getByRole("link", { name: "Back to Home" })).toHaveCount(0);

        await main.getByRole("button", { name: "Log in" }).click();
        await finishLogin(visitor, username);
        await expect(visitor).toHaveURL(new RegExp(`/${id}$`));
        await expect(visitor.getByRole("article").filter({ hasText: text })).toBeVisible();
    });
});

test.describe("on a visitor's phone", () => {
    test.use({ viewport: phone });

    test("an unknown address is named in the top bar, with Back", async ({ page }) => {
        await page.goto("/nothing-here");

        await expect(topBar(page).getByText("Page not found")).toBeVisible();
        await topBar(page).getByRole("link", { name: "Back" }).click();

        await expect(page).toHaveURL(/\/$/);
    });
});
