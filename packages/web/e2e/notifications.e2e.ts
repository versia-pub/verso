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

    const empty = page.getByText("No follow requests.");
    await expect(empty).toBeFocused();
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
