import type { Browser, Page } from "@playwright/test";
import {
    expect,
    holdLookups,
    logIn,
    newUsername,
    post,
    recordParent,
    subscribed,
    test,
    tokenOf,
} from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";
import { settled } from "./media-fixtures.ts";
import { likeAll } from "./notification-fixtures.ts";
import { scrollPageTo, scrollTop } from "./page-scroll.ts";

/** Notes each row of the list that animates from now on, and gives their text when called. */
const recordGrowing = async (page: Page): Promise<() => Promise<string[]>> => {
    await page.evaluate(() => {
        const grown = new Set<Element>();
        Object.assign(globalThis, { grown });

        const look = () => {
            for (const row of document.querySelectorAll(".notification-list__item")) {
                if (row.getAnimations().length > 0) grown.add(row);
            }
            requestAnimationFrame(look);
        };
        look();
    });

    return () =>
        page.evaluate(() =>
            [...(globalThis as unknown as { grown: Set<Element> }).grown]
                .map((row) => row.textContent ?? "")
        );
};

/** Opens All with likes of two posts, the one of "Older" below the one of "Newer". */
const openLiked = async (page: Page, browser: Browser) => {
    await logIn(page, newUsername("watcher"));
    const token = await tokenOf(page);
    const older = await post(page, token, "Older");
    const newer = await post(page, token, "Newer");
    const live = await post(page, token, "Live");
    await likeAll(browser, [older.id, newer.id]);
    const ready = subscribed(page, "stream", "user");
    await page.goto("/notifications");
    const rows = page.locator(".notification-list__item");
    await expect(rows).toHaveCount(2);
    await ready;

    return { older, newer, live, rows };
};

test("a live notification grows in at the top, and so does a group it moves there", async ({ page, browser }) => {
    const { older, live, rows } = await openLiked(page, browser);
    const grown = await recordGrowing(page);

    await likeAll(browser, [older.id]);

    await expect(rows.first()).toContainText("Older");
    await expect(rows).toHaveCount(2);
    await expect.poll(async () => (await grown()).length).toBe(1);
    expect((await grown())[0]).toContain("Older");

    await likeAll(browser, [live.id]);

    await expect(rows.first()).toContainText("Live");
    await expect.poll(async () => (await grown()).length).toBe(2);
    expect((await grown())[1]).toContain("Live");
});

test("a live notification grows into an empty list", async ({ page, browser }) => {
    await logIn(page, newUsername("watcher"));
    const mine = await post(page, await tokenOf(page), "Live");
    const ready = subscribed(page, "stream", "user");
    await page.goto("/notifications");
    await expect(page.locator(".empty-state")).toBeVisible();
    await ready;
    const grown = await recordGrowing(page);

    await likeAll(browser, [mine.id]);

    await expect.poll(async () => (await grown()).length).toBe(1);
});

test("a row pushed down by a newer arrival doesn't grow in", async ({ page, browser }) => {
    const { older, newer, live, rows } = await openLiked(page, browser);
    // Arrivals wait behind the pill, so these are shown together.
    await page.setViewportSize({ width: 800, height: 260 });
    await scrollPageTo(page, 200);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(8);
    await likeAll(browser, [live.id, newer.id, older.id]);
    const pill = page.getByRole("button", { name: "3 new notifications" });
    await expect(pill).toBeVisible();
    // A click on a pill still moving scrolls the page to retry, which brings the rows in.
    await settled(page);
    const grown = await recordGrowing(page);

    await pill.click();

    await expect(rows).toContainText(["Older", "Newer", "Live"]);
    await expect.poll(async () => (await grown()).length).toBe(2);
    expect((await grown()).join()).not.toContain("Newer");
});

test.describe("with reduced motion", () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });

    test("a live notification doesn't grow in", async ({ page, browser }) => {
        const { live, rows } = await openLiked(page, browser);
        const grown = await recordGrowing(page);

        await likeAll(browser, [live.id]);

        await expect(rows.first()).toContainText("Live");
        await expect(rows).toHaveCount(3);
        expect(await grown()).toEqual([]);
    });
});

/** Has `other` reply to `parent`, mentioning `name`, which sends `name` a notification. */
const replyTo = async (browser: Browser, name: string, parent: string): Promise<void> => {
    const other = await browser.newPage();
    await logIn(other, newUsername("mira"));
    await post(other, await tokenOf(other), `@${name} the reply`, { in_reply_to_id: parent });
    await other.close();
};

test("a parent that arrives late grows in above its reply, which stays readable and moves only down", async ({ page, browser }) => {
    const name = newUsername("viewer");
    await logIn(page, name);
    const parent = await post(page, await tokenOf(page), "The parent");
    await replyTo(browser, name, parent.id);
    // The saved Home can have the parent.
    await forgetLaunch(page);
    const release = await holdLookups(page);

    await page.goto("/notifications");
    const reply = page.getByRole("article").filter({ hasText: "the reply" });
    await expect(reply).toBeVisible();
    await expect(page.getByText("The parent")).toHaveCount(0);
    const seen = await recordParent(page, "the reply");
    const before = await reply.locator(".status-header").evaluate((element) =>
        element.getBoundingClientRect().top
    );

    release();

    await expect(page.getByRole("article").filter({ hasText: "The parent" })).toBeVisible();
    await expect.poll(async () => (await seen()).animated).toBe(true);
    await expect.poll(() =>
        page.locator(".thread-status__parent").evaluate((element) => element.getAnimations().length)
    ).toBe(0);
    const { tops, first } = await seen();
    expect(first).toBeCloseTo(before, 0);
    expect(tops.every((top, i) => i === 0 || top >= tops[i - 1] - 0.5)).toBe(true);
    expect(tops.at(-1)).toBeGreaterThan(before + 20);
    await expect(reply).toBeVisible();
});

test("a parent the store has from the start doesn't grow in", async ({ page, browser }) => {
    const name = newUsername("viewer");
    await logIn(page, name);
    const parent = await post(page, await tokenOf(page), "The parent");
    await replyTo(browser, name, parent.id);
    await page.goto("/");
    await expect(page.getByRole("article").filter({ hasText: "The parent" })).toBeVisible();
    const seen = await recordParent(page, "the reply");

    await page.locator("header.side-nav").getByRole("link", { name: /^Notifications/ }).click();

    await expect(page.getByRole("article").filter({ hasText: "the reply" })).toBeVisible();
    await expect(page.locator(".thread-status__parent")).toHaveCount(1);
    // Gives an animation that was wrongly started time to show.
    await page.waitForTimeout(500);
    expect((await seen()).animated).toBe(false);
});

test.describe("with reduced motion", () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });

    test("a parent that arrives late doesn't grow in", async ({ page, browser }) => {
        const name = newUsername("viewer");
        await logIn(page, name);
        const parent = await post(page, await tokenOf(page), "The parent");
        await replyTo(browser, name, parent.id);
        // The saved Home can have the parent.
        await forgetLaunch(page);
        const release = await holdLookups(page);
        await page.goto("/notifications");
        await expect(page.getByRole("article").filter({ hasText: "the reply" })).toBeVisible();
        const seen = await recordParent(page, "the reply");

        release();

        await expect(page.locator(".thread-status__parent")).toHaveCount(1);
        await page.waitForTimeout(500);
        expect((await seen()).animated).toBe(false);
    });
});

test.describe("the panel beside the page", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("a live reply shows the viewer's post under its words", async ({ page, browser }) => {
        const name = newUsername("viewer");
        await logIn(page, name);
        const parent = await post(page, await tokenOf(page), "The parent");
        const ready = subscribed(page, "stream", "user");
        // A page that loads none of the viewer's posts.
        await page.goto("/bookmarks");
        const panel = page.getByRole("region", { name: "Notifications" });
        await expect(panel).toBeVisible();
        await ready;

        await replyTo(browser, name, parent.id);

        const row = panel.getByRole("listitem").filter({ hasText: "the reply" });
        await expect(row.locator(".notification-summary__about")).toHaveText("“The parent”");
    });
});
