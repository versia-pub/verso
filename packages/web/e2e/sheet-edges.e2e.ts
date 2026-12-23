import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { likeAll } from "./notification-fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";

const phone = { width: 390, height: 800 };
const desktop = { width: 1280, height: 800 };

/** Waits until `inner` is this far from the inside edges of `outer`. */
const expectInset = (
    outer: Locator,
    inner: Locator,
    inset: { top?: number; left: number },
): Promise<void> =>
    expect(async () => {
        const [out, box] = [await outer.boundingBox(), await inner.boundingBox()];
        const border = await outer.evaluate(({ clientLeft, clientTop }) => ({
            clientLeft,
            clientTop,
        }));

        expect(Math.round((box?.x ?? NaN) - (out?.x ?? NaN) - border.clientLeft)).toBe(inset.left);
        if (inset.top === undefined) return;

        expect(Math.round((box?.y ?? NaN) - (out?.y ?? NaN) - border.clientTop)).toBe(inset.top);
    }).toPass({ timeout: 5000 });

const sheet = (page: Page) => page.locator(".sheet");

const boxLeft = async (element: Locator): Promise<number> =>
    (await element.boundingBox())?.x ?? NaN;

/** Where the first text in `element` starts, which padding can set apart from its box. */
const textLeft = (element: Locator): Promise<number> =>
    element.evaluate((root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node !== null && node.textContent?.trim() === "") node = walker.nextNode();
        if (node === null) return NaN;

        const range = document.createRange();
        range.selectNodeContents(node);

        return range.getBoundingClientRect().left;
    });

/** Waits until all of these start at the same x, within half a pixel. */
const expectSameLeft = (...lefts: (() => Promise<number>)[]): Promise<void> =>
    expect(async () => {
        const [first = NaN, ...others] = await Promise.all(lefts.map((left) => left()));

        for (const other of others) expect(Math.abs(other - first)).toBeLessThanOrEqual(0.5);
    }).toPass({ timeout: 5000 });

test("a desktop sheet's first control is as far from its top as from its side", async ({ page }) => {
    await page.setViewportSize(desktop);
    await logIn(page, newUsername("edges"));

    for (
        const [path, control] of [
            ["/", page.getByRole("button", { name: "Timeline: Home" })],
            [
                "/notifications",
                page.getByRole("main").getByRole("link", { name: "All", exact: true }),
            ],
        ] as const
    ) {
        await page.goto(path);

        await expectInset(sheet(page), control, { top: 8, left: 8 });
    }
});

test("the panel's tabs meet the timeline header's line and its avatars' edge", async ({ page, browser }) => {
    await page.setViewportSize(desktop);
    await logIn(page, newUsername("edges"));
    const mine = await post(page, await tokenOf(page), "Under the line");
    await likeAll(browser, [mine.id]);
    await page.goto("/");

    const tabs = page.locator(".notifications-panel__tabs");
    // The line under "Home" is the first row's top border.
    const row = sheet(page).locator(".feed-list__list > li").first();

    await expect(async () => {
        const [above, below] = [await tabs.boundingBox(), await row.boundingBox()];
        const line = (above?.y ?? NaN) + (above?.height ?? NaN) - 1;

        expect(Math.abs(line - (below?.y ?? NaN))).toBeLessThanOrEqual(0.5);
    }).toPass({ timeout: 5000 });

    await expectSameLeft(
        () => textLeft(tabs.getByRole("tab", { name: "All", exact: true })),
        () => boxLeft(page.locator(".notifications-panel__scroll .avatar").first()),
    );
});

for (const [name, viewport] of [["phone", phone], ["desktop", desktop]] as const) {
    test(`tabs' text, avatars and names share an edge on a ${name}`, async ({ page, browser }) => {
        await page.setViewportSize(viewport);
        const username = newUsername("edges");
        await logIn(page, username);
        const token = await tokenOf(page);
        const mine = await post(page, token, "On one edge");
        await likeAll(browser, [mine.id]);
        const fan = await member(browser, "fan");
        await followAs(fan.page, fan.token, username);
        const main = page.getByRole("main");

        await page.goto("/notifications");

        const all = main.getByRole("link", { name: "All", exact: true });
        const row = main.locator(".notification-list__item .avatar").first();
        await expectSameLeft(() => textLeft(all), () => boxLeft(row));

        await page.goto(`/@${username}`);

        const sections = main.getByRole("navigation", { name: "Profile sections" });
        await expectSameLeft(
            () => textLeft(sections.getByRole("link").first()),
            () => boxLeft(main.getByRole("article").locator(".avatar").first()),
            () => textLeft(main.locator(".profile-header__name")),
            () => boxLeft(main.locator(".profile-header__avatar .avatar")),
        );

        await page.goto(`/@${username}/followers`);

        // The first tab here opens with its arrow.
        await expectSameLeft(
            () => boxLeft(main.getByRole("link", { name: "Posts", exact: true }).locator("svg")),
            () => boxLeft(main.locator(".profile-person .avatar").first()),
            () => textLeft(main.locator(".profile-header__name")),
        );
    });

    test(`a group's first picture starts on its sentence's edge on a ${name}`, async ({ page, browser }) => {
        await page.setViewportSize(viewport);
        await logIn(page, newUsername("edges"));
        const mine = await post(page, await tokenOf(page), "Liked twice");
        await likeAll(browser, [mine.id]);
        await likeAll(browser, [mine.id]);

        await page.goto("/notifications");

        const main = page.getByRole("main");
        await expectSameLeft(
            () => boxLeft(main.locator(".notification-stack .avatar").first()),
            // Its first link is a name, after the hidden "Unread:".
            () =>
                textLeft(main.locator(".notification-summary__said").first().locator("a").first()),
        );
    });
}

test("a phone's timeline starts right under the top bar's line", async ({ page }) => {
    await page.setViewportSize(phone);
    await logIn(page, newUsername("edges"));
    await post(page, await tokenOf(page), "#edges start here");

    for (const path of ["/", "/tags/edges"]) {
        await page.goto(path);

        const first = sheet(page).locator(".feed-list__list > li").first();
        await expectInset(sheet(page), first, { top: 0, left: 0 });
        await expect(first).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    }
});

for (const [name, viewport] of [["phone", phone], ["desktop", desktop]] as const) {
    test(`a thread's first post starts at the sheet's top on a ${name}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const username = newUsername("edges");
        await logIn(page, username);
        const { id } = await post(page, await tokenOf(page), "Top of the thread");

        await page.goto(`/@${username}/${id}`);

        const first = sheet(page).locator(".thread__item").first();
        await expectInset(sheet(page), first, { top: 0, left: 0 });
    });
}

for (const [name, viewport, left] of [["phone", phone, 16], ["desktop", desktop, 20]] as const) {
    test(`the welcome text lines up with the posts on a ${name}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto("/");

        await expectInset(sheet(page), page.locator(".welcome__title"), { left });
        // A phone's welcome has no button of its own.
        if (name === "phone") return;

        const button = page.getByRole("main").getByRole("button", { name: "Log in" });
        await expectInset(sheet(page), button, { left });
    });
}

test.describe("when a list can't load", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    for (
        const [name, viewport, left] of [["phone", phone, 16], ["desktop", desktop, 20]] as const
    ) {
        test(`the notice lines up with the rows on a ${name}`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await logIn(page, newUsername("edges"));
            const notice = sheet(page).locator(".list-notice");
            await page.route("**/api/v1/timelines/public*", (route) => route.abort());
            await page.route("**/api/v1/follow_requests*", (route) => route.abort());

            for (const path of ["/explore/local", "/notifications/requests"]) {
                await page.goto(path);

                await expectInset(sheet(page), notice, { left });
            }
        });
    }

    test("the notice lines up with the rows in the notifications panel", async ({ page }) => {
        await page.setViewportSize(desktop);
        await logIn(page, newUsername("edges"));
        await page.route("**/api/v2/notifications?*", (route) => route.abort());
        await page.goto("/");

        const panel = page.getByRole("region", { name: "Notifications" });

        await expectInset(panel, panel.locator(".list-notice"), { left: 20 });
    });
});
