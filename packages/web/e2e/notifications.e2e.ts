import type { WebSocketRoute } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { likeAll } from "./notification-fixtures.ts";
import { followAs } from "./profile-fixtures.ts";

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

    await expect(page.getByText("You’re all caught up.")).toBeVisible();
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
    await expect(page.getByText("Liked by someone")).toHaveCount(0);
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

test("an opened group shows four people, then the rest from the keyboard", async ({ page, browser }) => {
    await logIn(page, newUsername("popular"));
    const mine = await post(page, await tokenOf(page), "Liked by five");
    for (let i = 0; i < 5; i++) await likeAll(browser, [mine.id]);

    await page.goto("/notifications");
    await page.getByRole("button", { name: "Show all 5 accounts" }).click();
    const people = page.locator(".notification-accounts").getByRole("listitem");
    await expect(people).toHaveCount(4);

    await page.getByRole("button", { name: "1 more" }).press("Enter");

    await expect(people).toHaveCount(5);
    await expect(people.nth(4)).toBeFocused();
});

test("an opened group of followers names everyone and follows back", async ({ page, browser }) => {
    const name = newUsername("followed");
    await logIn(page, name);
    const followers = [newUsername("mira"), newUsername("sana")];
    for (const follower of followers) {
        const other = await browser.newPage();
        await logIn(other, follower);
        const token = await tokenOf(other);
        const headers = { Authorization: `Bearer ${token}` };
        const named = await other.request.patch("/api/v1/accounts/update_credentials", {
            headers,
            form: { display_name: `Name of ${follower}` },
        });
        expect(named.ok(), await named.text()).toBe(true);
        await followAs(other, token, name);
        await other.close();
    }

    await page.goto("/notifications");
    await page.getByRole("button", { name: "Show all 2 accounts" }).click();
    const accounts = page.locator(".notification-accounts");

    for (const follower of followers) {
        await expect(accounts.getByRole("link", { name: `Name of ${follower}` })).toBeVisible();
    }

    await accounts.getByRole("button", { name: `Follow back @${followers[0]}` }).click();

    await expect(accounts.getByRole("button", { name: `Following @${followers[0]}, unfollow` }))
        .toBeVisible();
    await expect(accounts.getByRole("button", { name: `Follow back @${followers[1]}` }))
        .toBeVisible();
});

test("Mentions and the unread count catch up after a reconnect", async ({ page, browser }) => {
    // Below 1160px, so the panel beside the page doesn't mark them read first.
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
