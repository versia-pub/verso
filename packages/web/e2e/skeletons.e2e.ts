import type { Page } from "@playwright/test";
import { closeSocket, expect, post, test, tokenOf } from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";
import { scrollPageTo } from "./page-scroll.ts";
import { freshViewer, hold, main, rows } from "./skeleton-fixtures.ts";

const HOME = /\/api\/v1\/timelines\/home/;

/** When a skeleton was added and first shown, which are the same if it showed from the start. */
type Appearance = { added: number; shown?: number };

/** Records every skeleton in the main column from the next page load on. */
const recordSkeletons = async (page: Page): Promise<void> => {
    await page.addInitScript(() => {
        const seen: { added: number; shown?: number }[] = [];
        Object.assign(globalThis, { skeletons: seen });
        const isShown = (element: Element) => element.classList.contains("skeleton__fade--shown");

        new MutationObserver((mutations) => {
            const added = mutations.flatMap((mutation) => [...mutation.addedNodes])
                .filter((node) => node instanceof Element)
                .flatMap((element) => [
                    ...(element.matches(".skeleton__fade") ? [element] : []),
                    ...element.querySelectorAll(".skeleton__fade"),
                ]);

            // The side panel has a skeleton of its own.
            for (const element of new Set(added)) {
                if (element.closest("main") === null) continue;

                const added = performance.now();
                const record: (typeof seen)[number] = {
                    added,
                    shown: isShown(element) ? added : undefined,
                };
                seen.push(record);
                if (record.shown !== undefined) continue;

                new MutationObserver((_, observer) => {
                    if (!isShown(element)) return;

                    record.shown = performance.now();
                    observer.disconnect();
                }).observe(element, { attributeFilter: ["class"] });
            }
        }).observe(document, { childList: true, subtree: true });
    });
};

const skeletons = (page: Page): Promise<Appearance[]> =>
    page.evaluate(() => (globalThis as unknown as { skeletons: Appearance[] }).skeletons);

test("shows placeholder rows until the posts arrive", async ({ page }) => {
    await freshViewer(page);
    const text = `held ${crypto.randomUUID().slice(0, 8)}`;
    await post(page, await tokenOf(page), text);
    await forgetLaunch(page);
    const release = await hold(page, HOME);

    await page.goto("/");

    await expect(rows(main(page))).toHaveCount(6);
    await expect(main(page).locator(".skeleton__fade")).toHaveCSS("opacity", "1");
    await expect(main(page).locator(".skeleton__fade")).toHaveAttribute("aria-hidden", "true");
    const status = main(page).getByRole("status").filter({ hasText: "Loading posts…" });
    await expect(status).toBeAttached();
    // Which would hold the announcement back.
    await expect(main(page).locator("[aria-busy=true]")).toHaveCount(0);

    release();

    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
});

test("an empty feed ends on the empty text", async ({ page }) => {
    await freshViewer(page);
    const release = await hold(page, HOME);
    await page.goto("/");
    await expect(rows(main(page))).toHaveCount(6);

    release();

    await expect(page.getByText("Nothing here yet")).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
});

test("the rows stay hidden at first, so that a fast load shows none", async ({ page }) => {
    await freshViewer(page);
    await recordSkeletons(page);
    const release = await hold(page, HOME);

    await page.goto("/");

    await expect(main(page).locator(".skeleton__fade--shown")).toBeAttached();
    // The account check has a skeleton of its own, which can go before it shows.
    const seen = await skeletons(page);
    const shown = Math.min(...seen.map((skeleton) => skeleton.shown ?? Infinity));
    // The delay is 150 ms, counted from just before the first rows are added.
    expect(shown - seen[0].added).toBeGreaterThan(100);
    release();
});

test("a second skeleton in the same wait shows from the start", async ({ page }) => {
    await freshViewer(page);
    await recordSkeletons(page);
    const release = await hold(page, /\/api\/v1\/timelines\/(home|public)/);
    await page.goto("/");
    await expect(main(page).locator(".skeleton__fade--shown")).toBeAttached();
    const before = (await skeletons(page)).length;

    await page.getByRole("banner").getByRole("link", { name: "Explore" }).click();

    await expect.poll(async () => (await skeletons(page)).length).toBe(before + 1);
    const { added, shown } = (await skeletons(page))[before];
    expect(shown).toBe(added);
    release();
});

test("a loaded, empty feed keeps its text while it loads again", async ({ page }) => {
    await freshViewer(page);
    await page.goto("/");
    await expect(page.getByText("Nothing here yet")).toBeVisible();
    await page.getByRole("banner").getByRole("link", { name: "Explore" }).click();
    await expect(page).toHaveURL(/\/explore\/local$/);
    const release = await hold(page, HOME);
    const again = page.waitForRequest(HOME);

    await page.getByRole("banner").getByRole("link", { name: "Home" }).click();
    await again;

    await expect(page.getByText("Nothing here yet")).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
    release();
});

test.describe("with reduced motion", () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });

    test("the rows show without animating", async ({ page }) => {
        await freshViewer(page);
        const release = await hold(page, HOME);

        await page.goto("/");

        const skeleton = main(page).locator(".skeleton__fade");
        await expect(skeleton).toHaveCSS("opacity", "1");
        expect(
            await skeleton.evaluate((element) => element.getAnimations({ subtree: true }).length),
        )
            .toBe(0);
        release();
    });
});

test.describe("when Home fails to load", () => {
    // The browser logs a failed request itself.
    test.use({ ignoredConsoleErrors: [/status of 500/] });

    test("no rows show, and Retry brings them back", async ({ page }) => {
        await freshViewer(page);
        await closeSocket(page);
        await page.route(HOME, (route) => route.fulfill({ status: 500, body: "{}" }));
        await page.goto("/");
        await expect(page.getByText("Couldn’t load posts.")).toBeVisible();
        await expect(page.locator(".skeleton")).toHaveCount(0);
        await page.unroute(HOME);
        const release = await hold(page, HOME);

        await main(page).getByRole("button", { name: "Retry" }).click();

        await expect(rows(main(page))).toHaveCount(6);
        await expect(main(page).locator(".list-frame__loading")).toBeFocused();
        release();
        await expect(page.getByText("Nothing here yet")).toBeVisible();
        await expect(main(page).locator(".list-frame__empty")).toBeFocused();
    });

    test("Retry has focus again after it fails", async ({ page }) => {
        await freshViewer(page);
        await closeSocket(page);
        await page.route(HOME, (route) => route.fulfill({ status: 500, body: "{}" }));
        await page.goto("/");
        const retry = main(page).getByRole("button", { name: "Retry" });
        const again = page.waitForResponse(HOME);

        await retry.click();
        await again;

        await expect(retry).toBeFocused();
    });
});

const NOTIFICATIONS = "**/api/v2/notifications*";

const tabs = (page: Page) => page.getByRole("navigation", { name: "Notifications" });

test("the notifications page shows its tabs over placeholder rows", async ({ page }) => {
    await freshViewer(page);
    const release = await hold(page, NOTIFICATIONS);

    await page.goto("/notifications");

    await expect(rows(page)).toHaveCount(6);
    await expect(tabs(page)).toBeVisible();
    await expect(page.getByRole("main").getByText("Loading notifications…")).toBeAttached();

    release();

    await expect(page.getByText("No notifications yet")).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
});

test("the rows carry on from the sign-in check to the list without blinking", async ({ page }) => {
    await freshViewer(page);
    await recordSkeletons(page);
    const answer = await hold(page, "**/api/v1/accounts/verify_credentials");
    const release = await hold(page, NOTIFICATIONS);
    await page.goto("/notifications");
    await expect(tabs(page)).toBeVisible();
    await expect(page.locator(".skeleton__fade--shown")).toBeAttached();

    answer();

    await expect.poll(async () => (await skeletons(page)).length).toBe(2);
    const [, { added, shown }] = await skeletons(page);
    expect(shown).toBe(added);
    await expect(rows(page)).toHaveCount(6);
    release();
});

test.describe("in the panel beside the page", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("placeholder rows fit it until the notifications arrive", async ({ page }) => {
        await freshViewer(page);
        const release = await hold(page, NOTIFICATIONS);

        await page.goto("/");

        const panel = page.getByRole("region", { name: "Notifications" });
        await expect(rows(panel)).toHaveCount(6);
        await expect(panel.getByRole("status").filter({ hasText: "Loading notifications…" }))
            .toBeAttached();
        await expect(panel.locator("[aria-busy=true]")).toHaveCount(0);
        expect(
            await panel.getByRole("tabpanel").evaluate((element) =>
                element.scrollWidth - element.clientWidth
            ),
        ).toBeLessThanOrEqual(0);

        release();

        await expect(panel.getByText("No notifications yet")).toBeVisible();
        await expect(panel.locator(".skeleton")).toHaveCount(0);
    });
});

test("the Requests tab shows placeholder rows until the requests arrive", async ({ page }) => {
    await freshViewer(page);
    const release = await hold(page, "**/api/v1/follow_requests*");

    await page.goto("/notifications/requests");

    await expect(rows(page)).toHaveCount(6);
    await expect(
        main(page).getByRole("status").filter({ hasText: "Loading follow requests…" }),
    ).toBeAttached();
    await expect(main(page).locator("[aria-busy=true]")).toHaveCount(0);

    release();

    await expect(page.getByText("No follow requests")).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
});

test.describe("when older posts fail to load", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("Retry moves focus to the first of them", async ({ page }) => {
        const older = (url: URL): boolean =>
            url.pathname === "/api/v1/timelines/home" && url.searchParams.has("max_id");
        await freshViewer(page);
        const token = await tokenOf(page);
        for (let i = 0; i < 22; i++) await post(page, token, `post number ${i}.`);
        await page.route(older, (route) => route.abort());
        await page.goto("/");
        await expect(main(page).getByText("post number 21.")).toBeVisible();
        await expect(async () => {
            await scrollPageTo(page, "end");
            await expect(main(page).getByText("Couldn’t load more posts.")).toBeInViewport({
                timeout: 200,
            });
        }).toPass();

        await page.unroute(older);
        await main(page).getByRole("button", { name: "Retry" }).press("Enter");

        await expect(main(page).getByRole("listitem").filter({ hasText: "post number 1." }))
            .toBeFocused();
    });
});

test.describe("when notifications fail to load", () => {
    // The browser logs a failed request itself.
    test.use({ ignoredConsoleErrors: [/status of 500/] });

    test("no rows show, and Retry brings them back", async ({ page }) => {
        await freshViewer(page);
        await closeSocket(page);
        await page.route(NOTIFICATIONS, (route) => route.fulfill({ status: 500, body: "{}" }));
        await page.goto("/notifications");
        await expect(page.getByText("Couldn’t load notifications.")).toBeVisible();
        await expect(page.locator(".skeleton")).toHaveCount(0);
        await page.unroute(NOTIFICATIONS);
        const release = await hold(page, NOTIFICATIONS);

        await main(page).getByRole("button", { name: "Retry" }).click();

        await expect(rows(page)).toHaveCount(6);
        await expect(main(page).locator(".list-frame__loading")).toBeFocused();
        release();
        await expect(page.getByText("No notifications yet")).toBeVisible();
    });

    test("a failed account check says so, and the page's Retry brings the list up", async ({ page }) => {
        const CHECK = "**/api/v1/accounts/verify_credentials";
        await freshViewer(page);
        await page.route(CHECK, (route) => route.fulfill({ status: 500, body: "{}" }));
        await page.goto("/notifications");
        await expect(main(page).getByText("Couldn’t load notifications.", { exact: true }))
            .toBeVisible();
        await expect(page.locator(".skeleton")).toHaveCount(0);
        await page.unroute(CHECK);
        const release = await hold(page, CHECK);

        await main(page).getByRole("button", { name: "Retry" }).click();

        await expect(main(page).getByRole("button", { name: "Retrying…" })).toBeFocused();
        release();
        await expect(page.getByText("No notifications yet")).toBeVisible();
        await expect(page.locator("#main")).toBeFocused();
    });
});

test("the notifications page asks a visitor to log in without showing rows", async ({ page }) => {
    const release = await hold(page, "**/api/v2/instance");

    await page.goto("/notifications");

    await expect(page.getByText("Log in to see your notifications")).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
    release();
});
