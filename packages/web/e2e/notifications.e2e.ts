import type { Browser, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";

test("reaches the end of notifications whose groups span older pages", async ({ page, browser }) => {
    await logIn(page, newUsername("notified"));
    const mine = await post(page, await tokenOf(page), "Liked and followed");

    // Each account likes, then follows, so both groups have notifications on every older page.
    for (const name of ["mira", "sana", "juno"]) {
        const other = await browser.newPage();
        await logIn(other, newUsername(name));
        const headers = { Authorization: `Bearer ${await tokenOf(other)}` };

        for (
            const path of [
                `/api/v1/statuses/${mine.id}/favourite`,
                `/api/v1/accounts/${mine.account.id}/follow`,
            ]
        ) {
            expect((await other.request.post(path, { headers })).ok(), path).toBe(true);
        }

        await other.close();
    }

    const pages: string[] = [];
    page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/v2/notifications") pages.push(request.url());
    });

    await page.goto("/notifications");

    await expect(page.getByText("You're all caught up.")).toBeVisible();
    expect(pages.length).toBeLessThanOrEqual(5);
});

test("the tabs follow the route and Mentions lists only mentions", async ({ page, browser }) => {
    const name = newUsername("tabbed");
    await logIn(page, name);
    const mine = await post(page, await tokenOf(page), "Liked by someone");

    const other = await browser.newPage();
    await logIn(other, newUsername("mira"));
    const token = await tokenOf(other);
    const headers = { Authorization: `Bearer ${token}` };
    expect((await other.request.post(`/api/v1/statuses/${mine.id}/favourite`, { headers })).ok())
        .toBe(true);
    await post(other, token, `@${name} hi there`);
    await other.close();

    await page.goto("/notifications");
    const tabs = page.getByRole("navigation", { name: "Notifications" });

    await expect(tabs.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link", { name: "Mentions" })).not.toHaveAttribute("aria-current");

    await tabs.getByRole("link", { name: "Mentions" }).click();

    await expect(page).toHaveURL(/\/notifications\/mentions$/);
    await expect(tabs.getByRole("link", { name: "Mentions" })).toHaveAttribute(
        "aria-current",
        "page",
    );
    await expect(page.getByText("hi there")).toBeVisible();
    await expect(page.getByText(/favourited your post/i)).toHaveCount(0);
});

/** Makes `mine` a locked account and has one new account per name ask to follow it. */
const askToFollow = async (
    page: Page,
    browser: Browser,
    mine: { account: { id: string } },
    displayNames: readonly string[],
): Promise<void> => {
    const update = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: { locked: true },
    });
    expect(update.ok()).toBe(true);

    for (const displayName of displayNames) {
        const other = await browser.newPage();
        await logIn(other, newUsername("asker"));
        const headers = { Authorization: `Bearer ${await tokenOf(other)}` };
        const changed = await other.request.patch("/api/v1/accounts/update_credentials", {
            headers,
            data: { display_name: displayName },
        });
        expect(changed.ok(), await changed.text()).toBe(true);
        const followed = await other.request.post(`/api/v1/accounts/${mine.account.id}/follow`, {
            headers,
        });
        expect(followed.ok()).toBe(true);
        await other.close();
    }
};

const focusedTag = (page: Page): Promise<string> =>
    page.evaluate(() => document.activeElement?.tagName ?? "");

test("follow requests are listed on the Requests tab and can be accepted", async ({ page, browser }) => {
    await logIn(page, newUsername("locked"));
    const mine = await post(page, await tokenOf(page), "Hello");
    const long = "W".repeat(58);
    const names = [`Mira 🌸 ${newUsername("r")}`, long];
    await askToFollow(page, browser, mine, names);

    await page.goto("/notifications/requests");
    const tabs = page.getByRole("navigation", { name: "Notifications" });
    const requests = tabs.getByRole("link", { name: /^Requests/ });

    await expect(requests).toHaveAccessibleName("Requests 2 pending");
    await expect(requests).toHaveAttribute("aria-current", "page");
    await expect(requests).toContainText("· 2");
    await expect(page.getByRole("link", { name: names[0] })).toBeVisible();
    await expect(page.getByRole("link", { name: long })).toBeVisible();

    const overflows = () =>
        page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
    expect(await overflows()).toBe(false);
    await page.setViewportSize({ width: 360, height: 800 });
    expect(await overflows()).toBe(false);

    const accept = page.getByRole("button", { name: `Accept follow request from ${names[0]}` });
    await accept.click();

    await expect(page.getByRole("link", { name: names[0] })).toHaveCount(0);
    await expect(requests).toHaveAccessibleName("Requests 1 pending");
    await expect(
        page.getByRole("button", { name: `Accept follow request from ${long}` }),
    ).toBeFocused();
});

test("declining the last follow request leaves focus on the empty text", async ({ page, browser }) => {
    await logIn(page, newUsername("locked"));
    const mine = await post(page, await tokenOf(page), "Hello");
    const name = `Sana ${newUsername("r")}`;
    await askToFollow(page, browser, mine, [name]);

    await page.goto("/notifications/requests");
    await page.getByRole("button", { name: `Decline follow request from ${name}` }).click();

    await expect(page.locator(":focus")).toContainText("No follow requests");
    expect(await focusedTag(page)).not.toBe("BODY");
    await expect(
        page.getByRole("navigation", { name: "Notifications" }).getByRole("link", {
            name: "Requests",
            exact: true,
        }),
    ).toBeVisible();
});

/** Has a new account like each of `ids`, one notification each. */
const likeAll = async (browser: Browser, ids: readonly string[]): Promise<void> => {
    const other = await browser.newPage();
    await logIn(other, newUsername("liker"));
    const headers = { Authorization: `Bearer ${await tokenOf(other)}` };

    for (const id of ids) {
        expect((await other.request.post(`/api/v1/statuses/${id}/favourite`, { headers })).ok())
            .toBe(true);
    }

    await other.close();
};

/** The id the server holds as the notifications marker, or undefined. */
const markerOf = async (page: Page): Promise<string | undefined> => {
    const response = await page.request.get("/api/v1/markers?timeline[]=notifications", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    const body = await response.json();

    return body.notifications?.last_read_id;
};

/** Brings the page to the front and waits until the document reports focus, which seeing needs. */
const focus = async (page: Page): Promise<void> => {
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
};

test("opening All marks the notifications read", async ({ page, browser }) => {
    // Below 1100px, so the panel beside the page doesn't mark them read first.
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
    // Below 1100px, so the panel beside the page doesn't mark them read first.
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

test("a live notification does not move the marker until the viewer is back at the top", async ({ page, browser }) => {
    await logIn(page, newUsername("scroller"));
    const token = await tokenOf(page);
    const posts = [];
    for (let i = 0; i < 8; i++) posts.push(await post(page, token, `Post ${i}`));
    const fresh = await post(page, token, "Liked live");
    await likeAll(browser, posts.map(({ id }) => id));

    await page.setViewportSize({ width: 500, height: 300 });
    await page.goto("/notifications");
    await focus(page);
    await expect.poll(() => markerOf(page)).toBeDefined();
    const before = await markerOf(page);

    await page.evaluate(() => globalThis.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => globalThis.scrollY)).toBeGreaterThan(100);
    await likeAll(browser, [fresh.id]);

    await expect(page.getByRole("button", { name: /new notification/i })).toBeVisible();
    await page.waitForTimeout(1000);
    expect(await markerOf(page)).toBe(before);

    await focus(page);
    await page.evaluate(() => globalThis.scrollTo(0, 0));

    await expect.poll(() => markerOf(page)).not.toBe(before);
});

test.describe("the panel beside the page", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("lists notifications and switches tabs with the arrow keys", async ({ page, browser }) => {
        const name = newUsername("paneled");
        await logIn(page, name);
        const mine = await post(page, await tokenOf(page), "Liked beside");
        await likeAll(browser, [mine.id]);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        await post(other, await tokenOf(other), `@${name} hello panel`);
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const all = panel.getByRole("tab", { name: "All" });
        const mentions = panel.getByRole("tab", { name: "Mentions" });

        await expect(all).toHaveAttribute("aria-selected", "true");
        await expect(panel.getByText(/liked your post/i)).toBeVisible();

        await all.focus();
        await page.keyboard.press("ArrowRight");

        await expect(mentions).toBeFocused();
        await expect(mentions).toHaveAttribute("aria-selected", "true");
        await expect(panel.getByRole("tabpanel")).toHaveAccessibleName("Mentions");
        await expect(panel.getByText("hello panel")).toBeVisible();
        await expect(panel.getByText(/liked your post/i)).toHaveCount(0);

        await page.keyboard.press("Home");

        await expect(all).toBeFocused();
        await expect(all).toHaveAttribute("aria-selected", "true");
    });

    test("shows a mention compactly, with Reply and Favourite", async ({ page, browser }) => {
        const name = newUsername("compact");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const mention = await post(
            other,
            await tokenOf(other),
            `@${name} first line\n\nsecond line`,
        );
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const row = panel.getByRole("listitem").filter({ hasText: "second line" });

        await expect(row.getByText("second line")).toBeVisible();
        await expect(row.getByRole("article")).toHaveCount(0);
        await expect(row.getByRole("button")).toHaveCount(2);
        await expect(row.getByRole("link", { name: /posted/ })).toHaveAttribute(
            "href",
            new RegExp(mention.id),
        );

        const favourite = row.getByRole("button", { name: /^Favourite/ });
        await favourite.click();

        await expect(favourite).toHaveAttribute("aria-pressed", "true");

        await row.getByRole("button", { name: /^Reply/ }).click();

        await expect(page.getByRole("dialog", { name: "Reply" })).toBeVisible();
    });

    test("cuts long code and shows only the warning of a compact mention", async ({ page, browser }) => {
        const name = newUsername("clipped");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const token = await tokenOf(other);
        const code = Array.from({ length: 12 }, (_, i) => `line ${i} ${"wide ".repeat(30)}`);
        await post(other, token, `@${name}\n\n\`\`\`\n${code.join("\n")}\n\`\`\``, {
            content_type: "text/markdown",
        });
        await post(other, token, `@${name} the ending`, { spoiler_text: "Finale" });
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });

        await expect(panel.getByText("Finale")).toBeVisible();
        await expect(panel.getByText("the ending")).toHaveCount(0);
        const text = panel.locator(".status-clip__text");
        const lines = await text.evaluate((element) =>
            element.clientHeight / parseFloat(getComputedStyle(element).lineHeight)
        );
        expect(lines).toBeLessThan(6);
        const scroll = panel.getByRole("tabpanel");
        expect(await scroll.evaluate((element) => element.scrollWidth - element.clientWidth))
            .toBe(0);

        await page.goto("/notifications");
        await expect(page.getByRole("article")).toHaveCount(2);
    });

    test("is not shown on the notifications page", async ({ page }) => {
        await logIn(page, newUsername("paneless"));

        await page.goto("/");
        await expect(page.getByRole("region", { name: "Notifications" })).toBeVisible();

        await page.goto("/notifications");
        await expect(page.getByRole("link", { name: "Mentions" })).toBeVisible();
        await expect(page.getByRole("region", { name: "Notifications" })).toHaveCount(0);

        await page.goto("/notifications/mentions");
        await expect(page.getByRole("region", { name: "Notifications" })).toHaveCount(0);
    });

    test("marks the notifications read from the top of the All tab", async ({ page, browser }) => {
        // Hidden below 1100px, so the panel is not seen while the notification arrives.
        await page.setViewportSize({ width: 1024, height: 800 });
        await logIn(page, newUsername("paneled"));
        const mine = await post(page, await tokenOf(page), "Read beside");
        await likeAll(browser, [mine.id]);
        await page.getByText("Read beside").first().waitFor();
        await expect(
            page.getByRole("navigation").getByRole("link", {
                name: /^Notifications \(\d+ unread\)/,
            }),
        )
            .toBeVisible();
        // Gives a wrongly sent mark time to arrive.
        await page.waitForTimeout(1000);
        expect(await markerOf(page)).toBeUndefined();

        await page.setViewportSize({ width: 1280, height: 800 });
        await focus(page);

        await expect(
            page.getByRole("region", { name: "Notifications" }).getByText(/liked your post/i),
        )
            .toBeVisible();
        await expect.poll(() => markerOf(page)).toBeDefined();
    });

    test("a live notification waits behind a pill while the panel is scrolled down", async ({ page, browser }) => {
        // Hidden below 1100px, so the panel is not seen while the notifications arrive.
        await page.setViewportSize({ width: 1024, height: 800 });
        await logIn(page, newUsername("paneled"));
        const token = await tokenOf(page);
        const posts = [];
        for (let i = 0; i < 8; i++) posts.push(await post(page, token, `Post ${i}`));
        const fresh = await post(page, token, "Liked live beside");
        await likeAll(browser, posts.map(({ id }) => id));

        await page.setViewportSize({ width: 1280, height: 500 });
        await page.goto("/");
        await focus(page);
        await expect.poll(() => markerOf(page)).toBeDefined();
        const before = await markerOf(page);

        const scroll = page.locator(".notifications-panel__scroll");
        await scroll.evaluate((element) => element.scrollTo(0, element.scrollHeight));
        await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(
            50,
        );
        await likeAll(browser, [fresh.id]);

        const pill = scroll.locator(".notification-list__pill");
        await expect(pill).toBeVisible();
        await expect(pill).toHaveText(/new notification/i);
        // Gives a wrongly sent mark time to arrive.
        await page.waitForTimeout(1000);
        expect(await markerOf(page)).toBe(before);

        await pill.click();

        await expect.poll(() => markerOf(page)).not.toBe(before);
        await expect(pill).toHaveCount(0);
    });
});
