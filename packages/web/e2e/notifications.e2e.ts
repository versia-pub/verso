import type { Browser, Locator, Page, WebSocketRoute } from "@playwright/test";
import {
    expect,
    holdLookups,
    logIn,
    newUsername,
    post,
    recordParent,
    test,
    tokenOf,
} from "./fixtures.ts";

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
    await expect(page.locator(".notification-request time")).toHaveCount(0);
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

    const row = page.locator(".request-list__item").filter({ hasText: names[0] });
    await expect(row.getByText("Accepted", { exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /^Accepted the request from / }))
        .toHaveText(`Accepted the request from ${names[0]}`);
    await expect(requests).toHaveAccessibleName("Requests 1 pending");
    await expect(
        page.getByRole("button", { name: `Accept follow request from ${long}` }),
    ).toBeFocused();

    await expect(page.getByRole("link", { name: names[0] })).toHaveCount(0);
    await expect(page.getByRole("link", { name: long })).toBeVisible();
});

test("declining the last follow request shows the answer, then leaves focus on the empty text", async ({ page, browser }) => {
    await logIn(page, newUsername("locked"));
    const mine = await post(page, await tokenOf(page), "Hello");
    const name = `Sana ${newUsername("r")}`;
    await askToFollow(page, browser, mine, [name]);

    await page.goto("/notifications/requests");
    await page.getByRole("button", { name: `Decline follow request from ${name}` }).click();

    const outcome = page.getByText("Declined", { exact: true });
    await expect(outcome).toBeVisible();
    await expect(outcome).toBeFocused();

    await expect(page.locator(":focus")).toContainText("No follow requests");
    expect(await focusedTag(page)).not.toBe("BODY");
    await expect(page.locator(".request-list__item")).toHaveCount(0);
    await expect(
        page.getByRole("navigation", { name: "Notifications" }).getByRole("link", {
            name: "Requests",
            exact: true,
        }),
    ).toBeVisible();
});

test("follow requests answered in quick succession each show their answer, then leave", async ({ page, browser }) => {
    await logIn(page, newUsername("locked"));
    const mine = await post(page, await tokenOf(page), "Hello");
    const names = ["First", "Middle", "Last"].map((name) => `${name} ${newUsername("r")}`);
    await askToFollow(page, browser, mine, names);

    await page.goto("/notifications/requests");
    const answers = [["Accept", names[1]], ["Decline", names[0]], ["Accept", names[2]]];

    for (const [answer, name] of answers) {
        await page.getByRole("button", { name: `${answer} follow request from ${name}` }).click();

        const row = page.locator(".request-list__item").filter({ hasText: name });
        await expect(row.getByText(answer === "Accept" ? "Accepted" : "Declined", { exact: true }))
            .toBeVisible();
    }

    await expect(page.locator(".request-list__item")).toHaveCount(0);
    await expect(page.locator(":focus")).toContainText("No follow requests");
});

test.describe("when the server refuses an answer", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("a follow request that fails to be answered keeps its buttons and says so", async ({ page, browser }) => {
        await logIn(page, newUsername("locked"));
        const mine = await post(page, await tokenOf(page), "Hello");
        const name = `Mira ${newUsername("r")}`;
        await askToFollow(page, browser, mine, [name]);
        await page.route("**/api/v1/follow_requests/*/authorize", (route) => route.abort());

        await page.goto("/notifications/requests");
        await page.getByRole("button", { name: `Accept follow request from ${name}` }).click();

        await expect(page.getByText("Couldn't accept the request.")).toBeVisible();
        await expect(page.getByRole("button", { name: `Accept follow request from ${name}` }))
            .toBeVisible();
        await expect(page.getByText("Accepted", { exact: true })).toHaveCount(0);
        await expect(page.getByText("Couldn't load follow requests.")).toHaveCount(0);
    });

    test("a refused answer on the All tab shows the toast and no load error", async ({ page, browser }) => {
        await logIn(page, newUsername("locked"));
        const mine = await post(page, await tokenOf(page), "Hello");
        const name = `Sana ${newUsername("r")}`;
        await askToFollow(page, browser, mine, [name]);
        await page.route("**/api/v1/follow_requests/*/reject", (route) => route.abort());

        await page.goto("/notifications");
        await page.getByRole("button", { name: `Decline follow request from ${name}` }).click();

        await expect(page.getByText("Couldn't decline the request.")).toBeVisible();
        await expect(page.getByRole("button", { name: `Accept follow request from ${name}` }))
            .toBeVisible();
        await expect(page.getByText("Couldn't load follow requests.")).toHaveCount(0);
    });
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

test("an answered follow request on the All tab shows the answer, then leaves focus on the list", async ({ page, browser }) => {
    await logIn(page, newUsername("locked"));
    const token = await tokenOf(page);
    const mine = await post(page, token, "Liked");
    const name = `Mira 🌸 ${newUsername("r")}`;
    await likeAll(browser, [mine.id]);
    await askToFollow(page, browser, mine, [name]);

    await page.goto("/notifications");
    const rows = page.locator(".notification-list__item");
    await expect(rows).toHaveCount(2);
    await page.getByRole("button", { name: `Accept follow request from ${name}` }).click();

    const outcome = page.getByText("Accepted", { exact: true });
    await expect(outcome).toBeVisible();
    await expect(outcome).toBeFocused();
    await expect(page.getByRole("status").filter({ hasText: /^Accepted the request from / }))
        .toHaveText(`Accepted the request from ${name}`);

    await expect(rows).toHaveCount(1);
    await expect(page.locator(".notification-list__list")).toBeFocused();
});

test("answering in All moves focus to the next open request, past a row of another kind", async ({ page, browser }) => {
    await logIn(page, newUsername("locked"));
    const mine = await post(page, await tokenOf(page), "Liked");
    const names = [`Mira 🌸 ${newUsername("r")}`, "W".repeat(58)];
    await askToFollow(page, browser, mine, [names[0]]);
    await likeAll(browser, [mine.id]);
    await askToFollow(page, browser, mine, [names[1]]);
    await page.setViewportSize({ width: 320, height: 800 });

    await page.goto("/notifications");
    await expect(page.locator(".notification-list__item")).toHaveCount(3);
    await expect(page.locator(".notification-request time")).toHaveCount(2);

    const accept = (name: string) =>
        page.getByRole("button", { name: `Accept follow request from ${name}` });
    const decline = (name: string) =>
        page.getByRole("button", { name: `Decline follow request from ${name}` });

    // Buttons share a line, and start in the text column, level with the name.
    const [first, second, link] = await Promise.all([
        accept(names[1]).boundingBox(),
        decline(names[1]).boundingBox(),
        page.getByRole("link", { name: names[1] }).boundingBox(),
    ]);
    expect(first?.y).toBe(second?.y);
    expect(first?.x).toBe(link?.x);
    expect(
        await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth
        ),
    ).toBe(false);

    await decline(names[1]).click();

    await expect(accept(names[0])).toBeFocused();
});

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

    // Scrolls again if the page was still settling and went back to the top.
    await expect.poll(() =>
        page.evaluate(() => {
            globalThis.scrollTo(0, document.documentElement.scrollHeight);

            return globalThis.scrollY;
        })
    ).toBeGreaterThan(100);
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

    test("shows a mention compactly, with every action", async ({ page, browser }) => {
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
        await expect(row.getByRole("button")).toHaveCount(4);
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

/** Resolves once the page subscribes to the user stream, so what happens after it arrives live. Call before navigating. */
const subscribed = (page: Page): Promise<void> =>
    new Promise((resolve) => {
        page.on("websocket", (socket) =>
            socket.on("framesent", ({ payload }) => {
                const message = JSON.parse(String(payload));
                if (message.type === "subscribe" && message.stream === "user") resolve();
            }));
    });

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
    const ready = subscribed(page);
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
    const ready = subscribed(page);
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
    await page.setViewportSize({ width: 800, height: 120 });
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(8);
    await likeAll(browser, [live.id, newer.id, older.id]);
    const pill = page.getByRole("button", { name: "3 new notifications" });
    await expect(pill).toBeVisible();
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
    const release = await holdLookups(page);

    await page.goto("/notifications");
    const reply = page.getByRole("article").filter({ hasText: "the reply" });
    await expect(reply).toBeVisible();
    await expect(page.getByText("The parent")).toHaveCount(0);
    const seen = await recordParent(page, "the reply");
    const before = await reply.locator(".status__main").evaluate((element) =>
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

test("the account list of a group opens and closes while its button keeps focus", async ({ page, browser }) => {
    await logIn(page, newUsername("grouped"));
    const mine = await post(page, await tokenOf(page), "Liked twice");
    await likeAll(browser, [mine.id]);
    await likeAll(browser, [mine.id]);

    await page.goto("/notifications");
    const stack = page.getByRole("button", { name: "Show all 2 accounts" });
    const accounts = page.locator(".notification-accounts");

    await stack.click();

    await expect(stack).toHaveAttribute("aria-expanded", "true");
    await expect(accounts).toBeVisible();
    await expect(accounts.getByRole("listitem")).toHaveCount(2);
    await expect(stack).toBeFocused();

    await stack.click();

    await expect(accounts).toHaveCount(0);
    await expect(stack).toHaveAttribute("aria-expanded", "false");
    await expect(stack).toBeFocused();
});

/** Makes the page think the viewer looked away, or came back. Playwright pages always report focus. */
const looked = (page: Page, event: "blur" | "focus"): Promise<void> =>
    page.evaluate((type) => void dispatchEvent(new Event(type)), event);

/** Whether the unread bar of `row` is shown, which a transition may still be fading out. */
const barOpacity = (row: Locator): Promise<string> =>
    row.locator(".notification").evaluate((element) =>
        getComputedStyle(element, "::before").opacity
    );

test("unread bars stay while the viewer looks and clear when they return", async ({ page, browser }) => {
    // Below 1100px, so the panel beside the page doesn't mark them read first.
    await page.setViewportSize({ width: 1024, height: 800 });
    await logIn(page, newUsername("returner"));
    const token = await tokenOf(page);
    const first = await post(page, token, "First");
    const second = await post(page, token, "Second");
    await likeAll(browser, [first.id]);
    const ready = subscribed(page);
    await page.goto("/notifications");
    await focus(page);
    const rows = page.locator(".notification-list__item");
    const bars = page.locator(".notification--unread");
    await expect(rows).toHaveCount(1);
    await ready;
    await expect(bars).toHaveCount(1);
    await expect.poll(() => markerOf(page)).toBeDefined();
    const before = await markerOf(page);

    // Gives a bar that went too early time to go.
    await page.waitForTimeout(500);
    await expect(bars).toHaveCount(1);

    await looked(page, "blur");
    await likeAll(browser, [second.id]);

    await expect(rows).toHaveCount(2);
    await expect(bars).toHaveCount(2);
    expect(await markerOf(page)).toBe(before);

    await looked(page, "focus");

    await expect(bars).toHaveCount(1);
    await expect(rows.first().locator(".notification--unread")).toHaveCount(1);
    expect(await barOpacity(rows.first())).toBe("1");
    await expect.poll(() => barOpacity(rows.nth(1))).toBe("0");
    await expect.poll(() => markerOf(page)).not.toBe(before);

    await looked(page, "blur");
    await looked(page, "focus");

    await expect(bars).toHaveCount(0);
    await expect.poll(() => barOpacity(rows.first())).toBe("0");
});

test("Mentions and the unread count catch up after a reconnect", async ({ page, browser }) => {
    // Below 1100px, so the panel beside the page doesn't mark them read first.
    await page.setViewportSize({ width: 1024, height: 800 });
    const name = newUsername("away");
    await logIn(page, name);
    const mention = async (text: string): Promise<void> => {
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        await post(other, await tokenOf(other), `@${name} ${text}`);
        await other.close();
    };
    await mention("before");

    // The reconnect stays connecting until it is released.
    const released = Promise.withResolvers<void>();
    const routes: WebSocketRoute[] = [];
    await page.routeWebSocket(/\/api\/v1\/streaming/, async (route) => {
        routes.push(route);
        if (routes.length > 1) await released.promise;

        route.connectToServer();
    });
    await page.goto("/notifications/mentions");
    const unread = (count: number) =>
        page.getByRole("navigation").getByRole("link", { name: `Notifications (${count} unread)` });
    await expect(page.getByText("before")).toBeVisible();
    await expect(unread(1)).toBeVisible();
    await expect.poll(() => routes.length).toBe(1);

    await routes[0].close();
    await mention("while away");
    await expect.poll(() => routes.length).toBe(2);
    await expect(page.getByText("while away")).toHaveCount(0);
    released.resolve();

    await expect(page.getByText("while away")).toBeVisible();
    await expect(unread(2)).toBeVisible();
    await expect(page.getByText("before")).toBeVisible();
});
