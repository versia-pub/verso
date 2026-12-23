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
        const list = message?.closest(".feed-list, .paged-list-view, .page-status, .sheet__body");
        if (!message || !list) throw new Error("no empty state in the box");

        const { top, bottom } = message.getBoundingClientRect();
        const end = element.getBoundingClientRect().bottom -
            parseFloat(getComputedStyle(element).paddingBottom) -
            parseFloat(getComputedStyle(element).borderBottomWidth);

        return { above: top - list.getBoundingClientRect().top, below: end - bottom };
    });

const expectCentred = async (box: Locator): Promise<void> => {
    await expect(box.locator(".empty-state")).toBeVisible();

    const { above, below } = await spaceAround(box);

    expect(above).toBeGreaterThan(20);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
};

for (const width of [390, 1280]) {
    test(`an empty list's message is in the middle of its space at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const username = newUsername("empty");
        await logIn(page, username);
        const sheet = page.getByRole("main").locator(".sheet");
        const lists = ["/", "/notifications", "/notifications/requests", `/@${username}/followers`];

        for (const path of lists) {
            await page.goto(path);
            await expectCentred(sheet);
        }
    });
}

test("the notifications panel's empty message is in the middle of its space", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername("empty"));

    await page.goto("/");

    await expectCentred(page.locator(".notifications-panel__scroll"));
});

test("an empty list in a short window grows its page instead of clipping", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 320 });
    const username = newUsername("empty");
    await logIn(page, username);

    await page.goto(`/@${username}/followers`);

    const sheet = page.getByRole("main").locator(".sheet");
    await expect(sheet.locator(".empty-state")).toBeVisible();
    const { above, below } = await spaceAround(sheet);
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

    for (const width of [390, 1280]) {
        test(`the login prompt is in the middle of its space at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await closeToVisitors(page);
            const sheet = page.getByRole("main").locator(".sheet");
            // The desktop timeline has its name row above the prompt, which the helper doesn't measure.
            const paths = ["/notifications", "/@someone", "/@someone/1"];
            if (width === 390) paths.push("/explore/federated");

            for (const path of paths) {
                await page.goto(path);
                await expectCentred(sheet);
            }
        });
    }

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

    test("the login prompt fits at 320px with text twice the size", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        await closeToVisitors(page);

        for (const path of ["/explore/federated", "/notifications", "/@someone"]) {
            await page.goto(path);
            await page.evaluate(() =>
                document.documentElement.style.setProperty("font-size", "200%")
            );
            await expect(page.getByRole("main").getByRole("button", { name: "Log in" }))
                .toBeVisible();

            const width = await page.evaluate(() => document.documentElement.scrollWidth);
            expect(width).toBeLessThanOrEqual(320);
        }
    });
});

test.describe("when the server can't be reached", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    for (
        const [path, title] of [
            ["/@someone", "Couldn't load the profile"],
            ["/@someone/1", "Couldn't load the post"],
        ]
    ) {
        test(`${path} says so in the middle of its space`, async ({ page }) => {
            await page.route("**/api/v2/instance", (route) => route.abort());

            await page.goto(path);

            const main = page.getByRole("main");
            await expect(main.getByText(title, { exact: true })).toBeVisible();
            await expectCentred(main.locator(".sheet"));
            await expect(main.getByRole("button", { name: "Retry" })).toBeVisible();
        });
    }
});
