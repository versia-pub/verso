import type { Locator } from "@playwright/test";
import {
    closeToVisitors,
    expect,
    finishLogin,
    logIn,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";

/** The space above and below an empty state, from what's above it to the end of its box. */
const spaceAround = (box: Locator): Promise<{ above: number; below: number }> =>
    box.evaluate((element) => {
        const message = element.querySelector(".empty-state");
        const list = message?.closest(".list-frame, .page-status, .page-panel__body");
        if (!message || !list) throw new Error("no empty state in the box");

        const { top, bottom } = message.getBoundingClientRect();
        const end = element.getBoundingClientRect().bottom -
            parseFloat(getComputedStyle(element).paddingBottom) -
            parseFloat(getComputedStyle(element).borderBottomWidth);

        return { above: top - list.getBoundingClientRect().top, below: end - bottom };
    });

test("an empty list in a short window grows its page instead of clipping", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 320 });
    const username = newUsername("empty");
    await logIn(page, username);

    await page.goto(`/@${username}/followers`);

    const body = page.getByRole("main").locator(".page-panel__body");
    await expect(body.locator(".empty-state")).toBeVisible();
    const { above, below } = await spaceAround(body);
    expect(above).toBeGreaterThanOrEqual(0);
    expect(below).toBeGreaterThanOrEqual(0);
});

test("the prompt's Log in button comes back to the page it was on", async ({ page }) => {
    await closeToVisitors(page);
    await page.goto("/explore/federated");

    await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
    await finishLogin(page, newUsername("return"));

    await expect(page).toHaveURL(/\/explore\/federated$/);
});

test.describe("on addresses the server doesn't know", () => {
    // The server answers a profile's or a thread's address with the app and a 404.
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("a tag, a profile and a thread ask a visitor to log in", async ({ page, browser }) => {
        const other = await browser.newPage();
        const username = newUsername("closed");
        await logIn(other, username);
        const { id } = await post(other, await tokenOf(other), "behind the login");
        await other.close();
        await closeToVisitors(page);
        const pages = [
            ["/tags/anything", "Log in to see posts"],
            [`/@${username}`, "Log in to see profiles"],
            [`/@${username}/${id}`, "Log in to see posts"],
        ];

        for (const [path, title] of pages) {
            await page.goto(path);

            const main = page.getByRole("main");
            await expect(main.getByText(title, { exact: true })).toBeVisible();
            await expect(main.getByRole("button", { name: "Log in" })).toBeVisible();
        }
    });
});

test.describe("when the server can't be reached", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    for (
        const [path, title] of [
            ["/@someone", "Couldn’t load the profile."],
            ["/@someone/1", "Couldn’t load the post."],
        ]
    ) {
        test(`${path} says so`, async ({ page }) => {
            await page.route("**/api/v2/instance", (route) => route.abort());

            await page.goto(path);

            const main = page.getByRole("main");
            await expect(main.getByText(title, { exact: true })).toBeVisible();
            await expect(page.locator(".toasts__item").getByRole("button", { name: "Retry" }))
                .toBeVisible();
        });
    }
});
