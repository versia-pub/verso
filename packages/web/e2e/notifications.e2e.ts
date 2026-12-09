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
