import type { Locator } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";

test.use({ viewport: { width: 320, height: 800 } });

/** How far the time of `line` ends past it, and whether it starts beside the name. */
const timeIn = (line: Locator): Promise<{ past: number; beside: boolean }> =>
    line.evaluate((element) => {
        const box = (part: string) => {
            const found = element.querySelector(part);
            if (found === null) throw new Error(`There is no ${part}`);

            return found.getBoundingClientRect();
        };
        const name = box("[class*='__name']");
        const time = box(".relative-time");

        return {
            past: time.right - element.getBoundingClientRect().right,
            beside: time.top < name.bottom,
        };
    });

test("at large text a long remote handle leaves the time inside its post and quote", async ({ page, browser }) => {
    await logIn(page, newUsername("reader"));
    const remote = await member(browser, "remote");
    await followAs(page, await tokenOf(page), remote.username);
    const quoted = await post(remote.page, remote.token, "The quoted post");
    await post(remote.page, remote.token, "The quoting post", { quoted_status_id: quoted.id });
    const acct = `${"a".repeat(40)}@${"long-".repeat(6)}domain.example`;
    await page.route(/\/api\/v1\/timelines\/home/, async (route) => {
        const response = await route.fetch();
        const statuses = await response.json();
        for (const status of statuses) {
            status.account.acct = acct;
            const inner = status.quote?.quoted_status;
            if (!inner) continue;
            inner.account.acct = acct;
            // A full date is the longest a time gets.
            inner.created_at = "2020-09-30T12:00:00.000Z";
        }
        await route.fulfill({ response, json: statuses });
    });

    await page.goto("/");
    const article = page.getByRole("article").filter({ hasText: "The quoting post" });
    const header = article.locator(".status-header");
    const quoteHead = article.locator(".status-quote__head");
    await expect(quoteHead).toBeVisible();

    for (const line of [header, quoteHead]) expect((await timeIn(line)).beside).toBe(true);

    await page.addStyleTag({ content: ":root { font-size: 125%; }" });

    // The bottom right corner of the name, above the time, whose target is taller than its line.
    const onName = await header.locator(".status-header__name").evaluate((name) => {
        name.scrollIntoView({ block: "center" });
        const { right, bottom } = name.getBoundingClientRect();

        return name.contains(document.elementFromPoint(right - 2, bottom - 2));
    });
    expect((await timeIn(header)).beside).toBe(false);
    expect(onName).toBe(true);

    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    for (const line of [header, quoteHead]) {
        const { past, beside } = await timeIn(line);
        expect(past).toBeLessThanOrEqual(0.5);
        expect(beside).toBe(false);
    }
    expect(await article.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});
