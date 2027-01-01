import type { Locator, Page, WebSocketRoute } from "@playwright/test";
import { expect, logIn, newUsername, post, subscribed, test, tokenOf } from "./fixtures.ts";
import { focus, likeAll, markerOf } from "./notification-fixtures.ts";
import { nextFrames, scrollPageTo, scrollTop } from "./page-scroll.ts";

test("opening All marks the notifications read", async ({ page, browser }) => {
    // Below 1160px, so the panel beside the page doesn't mark them read first.
    await page.setViewportSize({ width: 1024, height: 800 });
    await logIn(page, newUsername("reader"));
    const mine = await post(page, await tokenOf(page), "Read me");
    await likeAll(browser, [mine.id]);

    await page.goto("/");
    const nav = page.getByRole("navigation").getByRole("link", {
        name: "Notifications (1 unread)",
    });
    await expect(nav).toBeVisible();
    expect(await markerOf(page)).toBeUndefined();

    await focus(page);
    await nav.click();

    await expect(
        page.getByRole("navigation").getByRole("link", { name: /^Notifications \(\d+ unread\)/ }),
    ).toHaveCount(0);
    await expect.poll(() => markerOf(page)).toBeDefined();
});

test("opening Mentions does not move the marker", async ({ page, browser }) => {
    // Below 1160px, so the panel beside the page doesn't mark them read first.
    await page.setViewportSize({ width: 1024, height: 800 });
    const name = newUsername("quiet");
    await logIn(page, name);
    const token = await tokenOf(page);
    const mine = await post(page, token, "Liked quietly");
    await likeAll(browser, [mine.id]);
    const other = await browser.newPage();
    await logIn(other, newUsername("mira"));
    await post(other, await tokenOf(other), `@${name} hello`);
    await other.close();

    await page.goto("/notifications/mentions");
    await focus(page);

    await expect(page.getByText("hello")).toBeVisible();
    // Gives a wrongly sent mark time to arrive.
    await page.waitForTimeout(1000);
    expect(await markerOf(page)).toBeUndefined();
});

test("Mark all as read on Mentions clears the badge and what was new", async ({ page, browser }) => {
    // Below 1160px, so the panel beside the page doesn't mark them read first.
    await page.setViewportSize({ width: 1024, height: 800 });
    const name = newUsername("marker");
    await logIn(page, name);
    const mine = await post(page, await tokenOf(page), "Liked before the press");
    await likeAll(browser, [mine.id]);
    const other = await browser.newPage();
    await logIn(other, newUsername("mira"));
    await post(other, await tokenOf(other), `@${name} hello`);
    await other.close();
    await page.goto("/notifications/mentions");
    const badge = page.getByRole("navigation")
        .getByRole("link", { name: /^Notifications \(\d+ unread\)/ });
    const heading = page.getByRole("heading", { name: "New", exact: true });
    // Both have to be made before the press, or the later one is unread again.
    await expect(badge).toHaveAccessibleName("Notifications (2 unread)");
    await expect(heading).toBeVisible();

    await page.getByRole("button", { name: "Mark all as read" }).click();

    await expect(badge).toHaveCount(0);
    await expect(heading).toHaveCount(0);
    await expect.poll(() => markerOf(page)).toBeDefined();

    await page.getByRole("navigation", { name: "Notifications" })
        .getByRole("link", { name: "All" })
        .click();

    await expect(page.getByText("Liked before the press")).toBeVisible();
    await expect(heading).toHaveCount(0);
});

test("a live notification does not move the marker until the viewer is back at the top", async ({ page, browser }) => {
    await logIn(page, newUsername("scroller"));
    const token = await tokenOf(page);
    const posts = [];
    for (let i = 0; i < 8; i++) posts.push(await post(page, token, `Post ${i}`));
    const fresh = await post(page, token, "Liked live");
    await likeAll(browser, posts.map(({ id }) => id));
    // Notifications are made after the like is answered, and a late one would arrive live at the top.
    await expect.poll(async () =>
        (await (await page.request.get("/api/v1/notifications?limit=40", {
            headers: { Authorization: `Bearer ${token}` },
        })).json()).length
    ).toBe(posts.length);

    await page.setViewportSize({ width: 500, height: 300 });
    const ready = subscribed(page, "stream", "user");
    await page.goto("/notifications");
    await focus(page);
    await expect.poll(() => markerOf(page)).toBeDefined();
    const before = await markerOf(page);
    await ready;

    // Scrolls again if the page was still settling and went back to the top.
    await expect.poll(async () => {
        await scrollPageTo(page, "end");
        await nextFrames(page);

        return scrollTop(page);
    }).toBeGreaterThan(100);
    await likeAll(browser, [fresh.id]);

    await expect(page.getByRole("button", { name: /new notification/i })).toBeVisible();
    await page.waitForTimeout(1000);
    expect(await markerOf(page)).toBe(before);

    await focus(page);
    await scrollPageTo(page, 0);

    await expect.poll(() => markerOf(page)).not.toBe(before);
});

test.describe("when the server refuses the mark", () => {
    test.use({ ignoredConsoleErrors: [/status of 422/] });

    test("it isn't sent in a loop, and is sent again once the app reconnects", async ({ page, browser }) => {
        await page.setViewportSize({ width: 1024, height: 800 });
        await logIn(page, newUsername("refused"));
        const mine = await post(page, await tokenOf(page), "Read me later");
        await likeAll(browser, [mine.id]);
        const sockets: WebSocketRoute[] = [];
        await page.routeWebSocket(/\/api\/v1\/streaming/, (route) => {
            route.connectToServer();
            sockets.push(route);
        });
        let refused = 0;
        await page.route("**/api/v1/markers", async (route) => {
            if (route.request().method() !== "POST") return route.fallback();

            refused++;
            await route.fulfill({ status: 422, json: { error: "refused" } });
        });
        await page.goto("/notifications");
        await focus(page);
        await expect.poll(() => sockets.length).toBe(1);
        await expect.poll(() => refused).toBeGreaterThan(0);

        // Gives a loop time to show.
        await page.waitForTimeout(1000);
        expect(refused).toBeLessThan(10);

        await page.unroute("**/api/v1/markers");
        await sockets.at(-1)?.close();

        await expect.poll(() => markerOf(page)).toBeDefined();
    });
});

/** Makes the page think the viewer looked away, or came back. Playwright pages always report focus. */
const looked = (page: Page, event: "blur" | "focus"): Promise<void> =>
    page.evaluate((type) => void dispatchEvent(new Event(type)), event);

/** Whether the unread dot of `row` is shown, which a transition may still be fading out. */
const dotOpacity = (row: Locator): Promise<string> =>
    row.locator(".notification").evaluate((element) =>
        getComputedStyle(element, "::before").opacity
    );

test("unread dots stay while the viewer looks and clear when they return", async ({ page, browser }) => {
    // Below 1160px, so the panel beside the page doesn't mark them read first.
    await page.setViewportSize({ width: 1024, height: 800 });
    await logIn(page, newUsername("returner"));
    const token = await tokenOf(page);
    const first = await post(page, token, "First");
    const second = await post(page, token, "Second");
    await likeAll(browser, [first.id]);
    const ready = subscribed(page, "stream", "user");
    await page.goto("/notifications");
    await focus(page);
    const rows = page.locator(".notification-list__item");
    const dots = page.locator(".notification--unread");
    await expect(rows).toHaveCount(1);
    await ready;
    await expect(dots).toHaveCount(1);
    await expect.poll(() => markerOf(page)).toBeDefined();
    const before = await markerOf(page);

    // Gives a dot that went too early time to go.
    await page.waitForTimeout(500);
    await expect(dots).toHaveCount(1);

    await looked(page, "blur");
    await likeAll(browser, [second.id]);

    await expect(rows).toHaveCount(2);
    await expect(dots).toHaveCount(2);
    expect(await markerOf(page)).toBe(before);

    await looked(page, "focus");

    await expect(dots).toHaveCount(1);
    await expect(rows.first().locator(".notification--unread")).toHaveCount(1);
    expect(await dotOpacity(rows.first())).toBe("1");
    await expect.poll(() => dotOpacity(rows.nth(1))).toBe("0");
    await expect.poll(() => markerOf(page)).not.toBe(before);

    await looked(page, "blur");
    await looked(page, "focus");

    await expect(dots).toHaveCount(0);
    await expect.poll(() => dotOpacity(rows.first())).toBe("0");
});
