import type { Browser, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { likeAll } from "./notification-fixtures.ts";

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
    await expect(requests.locator(".count-badge")).toHaveText("2");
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

    const row = page.getByRole("main").locator("li[data-id]").filter({ hasText: names[0] });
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
    await expect(page.getByRole("main").locator("li[data-id]")).toHaveCount(0);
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

        const row = page.getByRole("main").locator("li[data-id]").filter({ hasText: name });
        await expect(row.getByText(answer === "Accept" ? "Accepted" : "Declined", { exact: true }))
            .toBeVisible();
    }

    await expect(page.getByRole("main").locator("li[data-id]")).toHaveCount(0);
    await expect(page.locator(":focus")).toContainText("No follow requests");
});

test.describe("when the server refuses an answer", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("a follow request that fails to be answered keeps its buttons and says so", async ({ page, browser }) => {
        await logIn(page, newUsername("locked"));
        const mine = await post(page, await tokenOf(page), "Hello");
        const name = `Mira ${newUsername("r")}`;
        await askToFollow(page, browser, mine, [name]);
        await page.route(
            "**/api/v1/follow_requests/*/authorize",
            (route) => route.fulfill({ status: 500 }),
        );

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
        await page.route(
            "**/api/v1/follow_requests/*/reject",
            (route) => route.fulfill({ status: 500 }),
        );

        await page.goto("/notifications");
        await page.getByRole("button", { name: `Decline follow request from ${name}` }).click();

        await expect(page.getByText("Couldn't decline the request.")).toBeVisible();
        await expect(page.getByRole("button", { name: `Accept follow request from ${name}` }))
            .toBeVisible();
        await expect(page.getByText("Couldn't load follow requests.")).toHaveCount(0);
    });
});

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
    await expect(page.locator(".feed-list__list")).toBeFocused();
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
