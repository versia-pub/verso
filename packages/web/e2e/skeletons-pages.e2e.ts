import type { Browser, Locator, Page } from "@playwright/test";
import { expect, post, test, tokenOf } from "./fixtures.ts";
import { member } from "./profile-fixtures.ts";
import { freshViewer, hold, main, rows } from "./skeleton-fixtures.ts";

const CONTEXT = /\/api\/v1\/statuses\/[^/]+\/context$/;
const LOOKUP = "**/api/v1/accounts/lookup*";
/** The class list of what only a screen reader gets. */
const HIDDEN = /\bvisually-hidden\b/;

const boxOf = async (locator: Locator): Promise<number[]> => {
    const box = await locator.boundingBox();

    return box === null ? [] : [box.x, box.y, box.width, box.height];
};

const expectSameBox = (actual: number[], expected: number[]): void => {
    expect(actual).toHaveLength(4);
    for (const [i, value] of actual.entries()) {
        expect(Math.abs(value - expected[i])).toBeLessThanOrEqual(1);
    }
};

/** Opens the post with `text` from Home, through the link of its time. */
const openFromHome = async (page: Page, text: string, id: string): Promise<void> => {
    await page.goto("/");
    await page.getByRole("article").filter({ hasText: text }).getByRole("link", {
        name: /, posted /,
    }).first().click();

    await expect(page).toHaveURL(new RegExp(`/${id}$`));
};

test("a thread opened by its address shows the post's shape, then the post", async ({ page }) => {
    await freshViewer(page);
    const text = `direct ${crypto.randomUUID().slice(0, 8)}`;
    const { id, account } = await post(page, await tokenOf(page), text);
    const release = await hold(page, CONTEXT);

    await page.goto(`/@${account.acct}/${id}`);

    const skeleton = main(page).locator(".skeleton");
    const avatar = skeleton.locator(".skeleton-post--focal .skeleton-avatar");
    await expect(rows(main(page))).toHaveCount(4);
    await expect(skeleton.locator(".skeleton__fade")).toHaveCSS("opacity", "1");
    await expect(main(page).getByRole("status").getByText("Loading post…")).toHaveClass(HIDDEN);
    await expect(main(page).getByText("Loading post…")).toHaveCount(1);
    const before = await boxOf(avatar);

    release();

    const article = main(page).getByRole("article").filter({ hasText: text });
    await expect(article).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    expectSameBox(await boxOf(article.locator(".status__avatar")), before);
});

test("reply rows show under a post while its replies load, and it stays put", async ({ page }) => {
    await freshViewer(page);
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    // A reply, so the page has room above it for what it replies to.
    const root = await post(page, token, `root ${tag}`);
    const focal = await post(page, token, `focal ${tag}`, { in_reply_to_id: root.id });
    await post(page, token, `first ${tag}`, { in_reply_to_id: focal.id });
    await post(page, token, `second ${tag}`, { in_reply_to_id: focal.id });
    const release = await hold(page, CONTEXT);

    await openFromHome(page, `focal ${tag}`, focal.id);

    const article = main(page).getByRole("article").filter({ hasText: `focal ${tag}` });
    await expect(rows(main(page))).toHaveCount(2);
    await expect(rows(main(page)).first()).toBeInViewport();
    await expect(rows(main(page)).last()).toBeInViewport();
    await expect(main(page).locator(".skeleton__pulse")).toHaveCSS("mask-image", "none");
    const before = await boxOf(article);
    expect((await boxOf(rows(main(page)).first()))[1]).toBeGreaterThanOrEqual(
        before[1] + before[3] - 1,
    );

    release();

    await expect(main(page).getByRole("article")).toHaveCount(4);
    await expect(rows(main(page))).toHaveCount(0);
    // Only its top, as the reply line goes once the post above it is there.
    expect(Math.abs((await boxOf(article))[1] - before[1])).toBeLessThanOrEqual(1);
});

test("a post without replies shows no rows while its thread loads", async ({ page }) => {
    await freshViewer(page);
    const text = `alone ${crypto.randomUUID().slice(0, 8)}`;
    const { id } = await post(page, await tokenOf(page), text);
    const release = await hold(page, CONTEXT);

    await openFromHome(page, text, id);

    await expect(main(page).getByText("Loading replies…")).toHaveClass(HIDDEN);
    await expect(main(page).locator(".skeleton")).toHaveCount(0);
    release();
    await expect(main(page).getByText("Loading replies…")).toHaveCount(0);
});

/** Signs in a viewer, and gives the username of another account. */
const otherAccount = async (page: Page, browser: Browser): Promise<string> => {
    await freshViewer(page);
    const { username } = await member(browser, "skeleton");

    return username;
};

for (const width of [1280, 390]) {
    test(`a profile's placeholder gives way to its header at ${width} wide`, async ({ page, browser }) => {
        const username = await otherAccount(page, browser);
        await page.setViewportSize({ width, height: 844 });
        const release = await hold(page, LOOKUP);

        await page.goto(`/@${username}`);

        const banner = main(page).locator(".profile-skeleton__banner");
        const avatar = main(page).locator(".profile-skeleton__avatar .skeleton-avatar");
        await expect(banner).toBeVisible();
        await expect(main(page).locator(".skeleton-post")).toHaveCount(4);
        await expect(main(page).getByRole("status").getByText("Loading profile…")).toHaveClass(
            HIDDEN,
        );
        await expect(main(page).locator(".profile-skeleton__button")).toBeVisible();
        const before = await boxOf(avatar);

        release();

        // The header's buttons make its row taller, and come with the relationship.
        await expect(main(page).getByRole("button", { name: `Follow @${username}` }))
            .toBeVisible();
        await expect(banner).toHaveCount(0);
        expectSameBox(await boxOf(main(page).locator(".profile-header__avatar .avatar")), before);
    });
}

test("a visitor's profile placeholder has no button", async ({ page, browser }) => {
    const { username } = await member(browser, "skeleton");
    await hold(page, LOOKUP);

    await page.goto(`/@${username}`);

    await expect(main(page).locator(".profile-skeleton__banner")).toBeVisible();
    await expect(main(page).locator(".profile-skeleton__button")).toHaveCount(0);
});

test("a follow list's placeholder has no post rows", async ({ page, browser }) => {
    const username = await otherAccount(page, browser);
    const release = await hold(page, LOOKUP);

    await page.goto(`/@${username}/following`);

    await expect(main(page).locator(".profile-skeleton__banner")).toBeVisible();
    await expect(main(page).locator(".skeleton-post")).toHaveCount(0);
    release();
    await expect(main(page).locator(".profile-header__name")).toBeVisible();
});

test.describe("when a profile fails to load", () => {
    // The browser logs a failed request itself.
    test.use({ ignoredConsoleErrors: [/status of 500/] });

    test("no placeholder shows, and Retry brings it back", async ({ page, browser }) => {
        const username = await otherAccount(page, browser);
        await page.route(LOOKUP, (route) => route.fulfill({ status: 500, body: "{}" }));
        await page.goto(`/@${username}`);
        await expect(main(page).getByText("Couldn't load the profile.")).toBeVisible();
        await expect(main(page).locator(".skeleton")).toHaveCount(0);
        await page.unroute(LOOKUP);
        const release = await hold(page, LOOKUP);

        await page.getByRole("button", { name: "Retry" }).click();

        await expect(main(page).locator(".profile-skeleton__banner")).toBeVisible();
        await expect(main(page).getByRole("status")).toBeFocused();
        release();
        await expect(main(page).locator(".profile-header__name")).toBeVisible();
        await expect(page.locator("#main")).toBeFocused();
    });
});
