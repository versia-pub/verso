import type { Locator, Page } from "@playwright/test";
import {
    accountMenu,
    expect,
    finishLogin,
    logIn,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";

/** Logs in on a desktop-sized window and posts a root, a reply and a reply to that. */
const chain = async (page: Page): Promise<{ acct: string; ids: string[]; texts: string[] }> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername("thread"));
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const texts = [`root ${tag}`, `reply ${tag}`, `deep ${tag}`];
    const root = await post(page, token, texts[0]);
    const reply = await post(page, token, texts[1], { in_reply_to_id: root.id });
    const deep = await post(page, token, texts[2], { in_reply_to_id: reply.id });

    return { acct: root.account.acct, ids: [root.id, reply.id, deep.id], texts };
};

test("a post's page shows what it replies to above it and the replies below, from the post", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[1]}`);

    const rows = page.getByRole("article");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(texts[0]);
    await expect(rows.nth(1)).toContainText(texts[1]);
    await expect(rows.nth(2)).toContainText(texts[2]);
    // Right under the post it answers, so it names its parent only to a screen reader.
    await expect(rows.nth(2).locator(".status__reply")).toHaveClass(/visually-hidden/);
    // The line from above ends at the row's padding, so the avatar starts there.
    const above = await rows.nth(1).locator(".status__layout").evaluate((layout) => {
        const avatar = layout.querySelector(".status__avatar");
        if (avatar === null) throw new Error("The post has no avatar");

        return avatar.getBoundingClientRect().top - layout.getBoundingClientRect().top -
            parseFloat(getComputedStyle(layout).paddingTop);
    });
    expect(Math.abs(above)).toBeLessThan(0.5);
});

test("a link to a post opens its page", async ({ page }) => {
    const { ids, texts } = await chain(page);

    await page.goto("/");
    await page.getByRole("article").filter({ hasText: texts[2] }).getByRole("link", {
        name: /, posted /,
    }).first().click();

    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    await expect(page.getByRole("article")).toHaveCount(3);
});

test.describe("a missing post", () => {
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("says so, with a way home", async ({ page }) => {
        const { acct } = await chain(page);

        await page.goto(`/@${acct}/0000000000000000000000000`);

        const main = page.getByRole("main");
        await expect(main.getByRole("heading", { name: "Post not found" })).toBeAttached();
        await expect(main.getByText("It doesn't exist, or you can't see it.")).toBeVisible();
        await main.getByRole("link", { name: "Back to Home" }).click();
        await expect(page).toHaveURL(/\/$/);
    });
});

test("the opened post shows its audience under its text and its counts beside the icons, and its replies are rows", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[1]}`);

    const focal = page.getByRole("article").filter({ hasText: texts[1] });
    await expect(focal.getByText("Public", { exact: true })).toBeVisible();
    await expect(focal.locator("time")).toHaveCount(1);
    await expect(focal.getByRole("link", { name: /posted/ })).toHaveCount(0);

    await focal.getByRole("button", { name: /^Like post/ }).click();

    await expect(focal.getByRole("button", { name: /^Like post.*, 1 like$/ })).toBeVisible();
    await expect(focal.getByRole("button", { name: /^Like post/ }).getByText("1", { exact: true }))
        .toBeVisible();
    await expect(page.getByRole("article").filter({ hasText: texts[2] }).getByText("Public"))
        .toHaveCount(0);
});

/** Holds the requests for a status's context until the returned function is called. */
const holdContext = async (page: Page): Promise<() => void> => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));

    await page.route(
        (url) => /^\/api\/v1\/statuses\/[^/]+\/context$/.test(url.pathname),
        async (route) => {
            await released;
            await route.continue();
        },
    );

    return release;
};

const topOf = (locator: Locator): Promise<number> =>
    locator.evaluate((element) => element.getBoundingClientRect().top);

const scrollY = (page: Page): Promise<number> => page.evaluate(() => globalThis.scrollY);

/**
 * Opens the post with `text` from Home, through the link of its time. Home has only the viewer's
 * posts, so posts of other tests don't push it out of the part of the list that has posts in it.
 */
const openFromHome = async (page: Page, text: string, id: string): Promise<void> => {
    await page.goto("/");
    await page.getByRole("article").filter({ hasText: text }).getByRole("link", {
        name: /, posted /,
    }).first().click();

    await expect(page).toHaveURL(new RegExp(`/${id}$`));
};

/** Checks the opened post shows at once and stays where it is when its ancestors arrive. */
const staysPut = async (page: Page, text: string, release: () => void): Promise<number> => {
    const focal = page.getByRole("article").filter({ hasText: text });
    await expect(focal).toHaveCount(1);
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(page.getByText("Loading replies…")).toBeVisible();
    const before = await topOf(focal);

    release();

    await expect(page.getByRole("article")).toHaveCount(3);
    await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
    expect(Math.abs(await topOf(focal) - before)).toBeLessThanOrEqual(1);
    await expect(page.getByText("Loading replies…")).toBeHidden();

    return before;
};

test("a post from a timeline shows at once, and its ancestors come in above without moving it", async ({ page }) => {
    const { ids, texts } = await chain(page);
    const release = await holdContext(page);

    await openFromHome(page, texts[1], ids[1]);

    await staysPut(page, texts[1], release);
});

test("on a phone the opened post stays below the top bar when its ancestors come in", async ({ page }) => {
    const { ids, texts } = await chain(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const release = await holdContext(page);

    await openFromHome(page, texts[1], ids[1]);
    const before = await staysPut(page, texts[1], release);

    const bar = await page.locator(".top-bar").boundingBox();
    expect(before).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0) - 1);
});

test("a post opened directly starts at the top of the window, with its ancestors above", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[1]}`);
    await expect(page.getByRole("article")).toHaveCount(3);
    const root = page.getByRole("article").filter({ hasText: texts[0] });

    await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
    expect(Math.abs(await topOf(page.locator(".thread__main")))).toBeLessThanOrEqual(1);
    expect(await topOf(root)).toBeLessThan(0);

    await page.evaluate(() => globalThis.scrollTo(0, 0));

    await expect(root).toBeInViewport();
});

test("a viewer who scrolled before the ancestors arrive doesn't see the post jump", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername("thread"));
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const root = await post(page, token, `root ${tag}`);
    const lines = Array.from({ length: 80 }, (_, i) => `line ${i}`).join("\n");
    const tall = await post(page, token, `tall ${tag}\n${lines}`, { in_reply_to_id: root.id });
    const release = await holdContext(page);

    await openFromHome(page, `tall ${tag}`, tall.id);
    const focal = page.getByRole("article").filter({ hasText: `tall ${tag}` });
    await expect(page.getByText("Loading replies…")).toBeVisible();
    await page.evaluate(() => globalThis.scrollTo({ top: 400, behavior: "instant" }));
    expect(await scrollY(page)).toBe(400);
    const before = await topOf(focal);

    release();

    await expect(page.getByRole("article")).toHaveCount(2);
    expect(Math.abs(await topOf(focal) - before)).toBeLessThanOrEqual(1);
});

test("a post opened from inside a thread keeps its place when its ancestors come in", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[0]}`);
    await expect(page.getByRole("article")).toHaveCount(3);
    const release = await holdContext(page);

    await page.getByRole("article").filter({ hasText: texts[1] }).getByRole("link", {
        name: /, posted /,
    }).first().click();

    await expect(page).toHaveURL(new RegExp(`/${ids[1]}$`));
    await staysPut(page, texts[1], release);
});

test("a thread gone back to shows at once and stays put while it refreshes", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[1]}`);
    await expect(page.getByRole("article")).toHaveCount(3);
    const release = await holdContext(page);

    await page.getByRole("article").filter({ hasText: texts[2] }).getByRole("link", {
        name: /, posted /,
    }).first().click();
    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    await expect(page.getByRole("article")).toHaveCount(1);
    await page.goBack();

    await expect(page).toHaveURL(new RegExp(`/${ids[1]}$`));
    await expect(page.getByRole("article")).toHaveCount(3);
    const focal = page.getByRole("article").filter({ hasText: texts[1] });
    const before = await topOf(focal);
    const refreshed = page.waitForResponse((response) =>
        response.url().endsWith(`/api/v1/statuses/${ids[1]}/context`)
    );
    release();
    await refreshed;

    await expect(page.getByRole("article")).toHaveCount(3);
    expect(Math.abs(await topOf(focal) - before)).toBeLessThanOrEqual(1);
});

test("going back to a thread puts it where it was scrolled to", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await logIn(page, newUsername("scroll"));
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const root = await post(page, token, `long ${tag}`);
    let last = root;
    for (let i = 0; i < 12; i++) {
        last = await post(page, token, `reply ${i} ${tag} ${"words ".repeat(30)}`, {
            in_reply_to_id: root.id,
        });
    }
    await page.goto(`/@${root.account.acct}/${root.id}`);
    await expect(page.getByRole("article")).toHaveCount(13);
    await page.evaluate(() =>
        globalThis.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" })
    );
    const scrolled = await scrollY(page);
    expect(scrolled).toBeGreaterThan(1000);

    await page.getByRole("article").filter({ hasText: `reply 11 ${tag}` }).getByRole("link", {
        name: /, posted /,
    }).first().click();
    await expect(page).toHaveURL(new RegExp(`/${last.id}$`));
    await page.goBack();

    await expect(page).toHaveURL(new RegExp(`/${root.id}$`));
    await expect.poll(() => scrollY(page)).toBe(scrolled);
});

test("switching accounts loads the open thread again", async ({ page }) => {
    const first = newUsername("first");
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, first);
    const text = `switch ${crypto.randomUUID().slice(0, 8)}`;
    const { id, account } = await post(page, await tokenOf(page), text);
    const second = newUsername("second");
    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);
    await page.goto(`/@${account.acct}/${id}`);
    await expect(page.getByRole("article")).toHaveCount(1);
    const release = await holdContext(page);

    await accountMenu(page, second).click();
    await page.getByRole("menuitem", { name: `Switch to @${first}` }).click();

    await expect(accountMenu(page, first)).toBeVisible();
    await expect(page.getByText(/^Loading (post|replies)…$/)).toBeVisible();

    release();

    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
    await expect(page.getByText(/^Loading (post|replies)…$/)).toHaveCount(0);
});

/** Records the text of every row of a thread a transition animates for longer than no time. */
const recordFades = async (page: Page): Promise<void> => {
    await page.addInitScript(() => {
        const fades: string[] = [];
        Object.assign(globalThis, { fades });
        const animate = Element.prototype.animate;
        // deno-lint-ignore verso/prefer-arrow-functions -- needs the element as `this`
        Element.prototype.animate = function (keyframes, options) {
            const duration = typeof options === "number" ? options : options?.duration;
            const row = this.matches(".thread__item");
            if (row && typeof duration === "number" && duration > 0) {
                fades.push(this.textContent ?? "");
            }

            return animate.call(this, keyframes, options);
        };
    });
};

const fadesOf = (page: Page): Promise<string[]> =>
    page.evaluate(() => (globalThis as unknown as { fades: string[] }).fades);

test("nothing fades when a post's page appears at once, and the replies that come later do", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);
    await recordFades(page);

    await page.goto(`/@${acct}/${ids[1]}`);
    await expect(page.getByRole("article")).toHaveCount(3);

    expect(await fadesOf(page)).toEqual([]);

    const release = await holdContext(page);
    await openFromHome(page, texts[1], ids[1]);
    await expect(page.getByText("Loading replies…")).toBeVisible();

    expect(await fadesOf(page)).toEqual([]);

    release();

    await expect(page.getByRole("article")).toHaveCount(3);
    await expect.poll(() => fadesOf(page)).toHaveLength(1);
    expect((await fadesOf(page))[0]).toContain(texts[2]);
    expect((await fadesOf(page))[0]).not.toContain(texts[0]);
});

test.describe("a post from a timeline whose thread fails to load", () => {
    test.use({ ignoredConsoleErrors: [/status of 500/] });

    test("stays, with a notice to retry the replies", async ({ page }) => {
        const { ids, texts } = await chain(page);
        let failing = true;
        await page.route(
            (url) => /^\/api\/v1\/statuses\/[^/]+\/context$/.test(url.pathname),
            (route) => failing ? route.fulfill({ status: 500, body: "{}" }) : route.continue(),
        );

        await openFromHome(page, texts[1], ids[1]);

        await expect(page.getByText("Couldn't load the replies.")).toBeInViewport();
        await expect(page.getByRole("article")).toHaveCount(1);
        await expect(page.getByText("Couldn't load the post.")).toHaveCount(0);

        failing = false;
        await page.getByRole("button", { name: "Retry" }).press("Enter");
        await expect(page.locator(".sheet [role=status]")).toBeFocused();

        await expect(page.getByRole("article")).toHaveCount(3);
        await expect(page.getByText("Couldn't load the replies.")).toHaveCount(0);
    });
});

for (
    const { count, label, fits } of [
        { count: 12, label: "12", fits: true },
        { count: 1234, label: "1.2K", fits: false },
    ]
) {
    const place = fits ? "on one line" : "with the bookmark and menu on a second line";

    test(`the actions line up with the text on a narrow phone, and counts of ${label} fit ${place}`, async ({ page }) => {
        const { acct, ids, texts } = await chain(page);
        await page.setViewportSize({ width: 320, height: 640 });
        // The opened post shows its counts apart from the actions, so the reply below it gets them.
        await page.route(
            (url) => url.pathname === `/api/v1/statuses/${ids[1]}/context`,
            async (route) => {
                const context = await (await route.fetch()).json();
                const counts = {
                    replies_count: count,
                    reblogs_count: count,
                    favourites_count: count,
                };
                const descendants = context.descendants.map((status: object) => ({
                    ...status,
                    ...counts,
                }));

                await route.fulfill({ json: { ...context, descendants } });
            },
        );

        await page.goto(`/@${acct}/${ids[1]}`);

        const row = page.getByRole("article").filter({ hasText: texts[2] });
        const reply = row.getByRole("button", {
            name: new RegExp(`^Reply to .*${label} replies$`),
        });
        await expect(reply).toBeVisible();
        // Each button's content, from its icon to the end of its count, and the row's edge.
        const { main, end, edge } = await row.locator(".status-actions").evaluate((bar) => {
            const spans = (group: string) =>
                [...bar.querySelectorAll(`${group} .status-actions__action`)].map((button) => {
                    const parts = [...button.querySelectorAll("svg, .status-actions__count")]
                        .map((part) => part.getBoundingClientRect());
                    const { top, bottom } = button.getBoundingClientRect();

                    return {
                        left: parts[0].left,
                        right: Math.max(...parts.map((part) => part.right)),
                        top,
                        bottom,
                    };
                });

            return {
                main: spans(".status-actions__main"),
                end: spans(".status-actions__end"),
                edge: bar.getBoundingClientRect().right,
            };
        });
        const text = await row.getByText(texts[2]).boundingBox();

        expect([main.length, end.length]).toEqual([5, 2]);
        // At least the narrow bar's two 4px bleeds apart, so hover boxes don't overlap.
        for (const line of fits ? [[...main, ...end]] : [main, end]) {
            for (const [i, span] of line.slice(1).entries()) {
                expect(span.left - line[i].right).toBeGreaterThanOrEqual(7.5);
                expect(Math.abs(span.top - line[i].top)).toBeLessThanOrEqual(1);
            }
        }
        if (!fits) expect(end[0].top).toBeGreaterThanOrEqual(main[0].bottom);
        // The last button ends at the row's edge.
        expect(Math.abs(end[1].right - edge)).toBeLessThanOrEqual(1);
        expect(Math.abs(main[0].left - (text?.x ?? Infinity))).toBeLessThanOrEqual(1);
    });
}

test("on a phone, tapping a post's text opens it, with a Post title and a Back link that goes back in history", async ({ page }) => {
    const { ids, texts } = await chain(page);
    await page.setViewportSize({ width: 390, height: 800 });

    await page.goto("/");
    const card = page.getByRole("article").filter({ hasText: texts[2] });
    await expect(card).toBeVisible();
    const index = await page.evaluate(() => navigation.currentEntry?.index);
    await card.getByText(texts[2]).click();

    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    const bar = page.locator("header.top-bar");
    await expect(bar).toContainText("Post");
    await page.getByRole("article").filter({ hasText: texts[1] }).getByText(texts[1]).click();
    await expect(page).toHaveURL(new RegExp(`/${ids[1]}$`));
    await bar.getByRole("link", { name: "Back" }).click();
    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    await bar.getByRole("link", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("article").filter({ hasText: texts[2] })).toBeVisible();
    // A link push would leave the index one above where it started.
    expect(await page.evaluate(() => navigation.currentEntry?.index)).toBe(index);
    await expect(bar.getByRole("link", { name: "Back" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible();
});

test("on a phone, Back on a post opened directly goes to Home", async ({ page }) => {
    const { acct, ids } = await chain(page);
    await page.setViewportSize({ width: 390, height: 800 });

    await page.goto(`/@${acct}/${ids[2]}`);
    const back = page.locator("header.top-bar").getByRole("link", { name: "Back" });
    await expect(back).toHaveAttribute("href", "/");
    await back.click();

    await expect(page).toHaveURL(/\/$/);
});

test("on a phone, Back's arrow sits on the posts' edge and the title stays centred", async ({ page }) => {
    const { acct, ids } = await chain(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`/@${acct}/${ids[2]}`);
    const bar = page.locator("header.top-bar");
    const back = bar.getByRole("link", { name: "Back" });
    await expect(back).toBeVisible();

    // A path's box leaves out its stroke, which is 2 of the icon's 24 units.
    const stroke = await back.locator("svg").evaluate((svg) => {
        const lefts = [...svg.querySelectorAll("path")].map((p) => p.getBoundingClientRect().left);

        return Math.min(...lefts) - svg.getBoundingClientRect().width / 24;
    });
    const middle = (element: Locator): Promise<number> =>
        element.evaluate((node) => {
            const { left, width } = node.getBoundingClientRect();

            return left + width / 2;
        });
    const title = await middle(bar.locator(".top-bar__title"));
    const button = await back.boundingBox();

    expect(stroke).toBeCloseTo(16, 0);
    expect(Math.abs(title - await middle(bar))).toBeLessThanOrEqual(0.5);
    expect(button?.width).toBe(44);
    expect(button?.x).toBeGreaterThanOrEqual(0);
});

test("tapping a link inside a post doesn't open the post", async ({ page }) => {
    const { acct, texts } = await chain(page);

    await page.goto("/");
    await page.getByRole("article").filter({ hasText: texts[2] }).getByRole("link", {
        name: new RegExp(`^${acct}`),
    }).first().click();

    await expect(page).toHaveURL(new RegExp(`/@${acct}$`));
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`/@${acct}$`));
});

test("tapping a button inside a post doesn't open the post", async ({ page }) => {
    const { texts } = await chain(page);
    await page.setViewportSize({ width: 390, height: 800 });

    await page.goto("/");
    const card = page.getByRole("article").filter({ hasText: texts[2] });
    await card.getByRole("button", { name: /^Like post by / }).click();

    await expect(card.getByRole("button", { name: /^Like post by /, pressed: true })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/$/);
});
