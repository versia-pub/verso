import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";
import { freshViewer, hold } from "./skeleton-fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";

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

/** How far each post's content is past it, for those where it is. Read at once, as rows come and go. */
const overflows = (page: Page): Promise<number[]> =>
    page.getByRole("article").evaluateAll((posts) =>
        posts.map((post) => post.scrollWidth - post.clientWidth).filter((past) => past !== 0)
    );

test("at large text a long remote handle leaves the time inside its post and quote", async ({ page, browser }) => {
    await logIn(page, newUsername("reader"));
    const remote = await member(browser, "remote");
    await followAs(page, await tokenOf(page), remote.username);
    const quoted = await post(remote.page, remote.token, "The quoted post");
    const quoting = await post(remote.page, remote.token, "The quoting post", {
        quoted_status_id: quoted.id,
    });
    // The reply joins the quoting post to it, which keeps that post's header to one row.
    await post(remote.page, remote.token, "The answer", { in_reply_to_id: quoting.id });
    await post(remote.page, remote.token, "The lone post");
    const acct = `${"a".repeat(40)}@${"long-".repeat(6)}domain.example`;
    await page.route(/\/api\/v1\/timelines\/home/, async (route) => {
        const response = await route.fetch();
        const statuses = await response.json();
        for (const status of statuses) {
            status.account.acct = acct;
            if (status.content.includes("The lone post")) {
                status.created_at = "2020-09-30T12:00:00.000Z";
            }
            const inner = status.quote?.quoted_status;
            if (!inner) continue;
            inner.account.acct = acct;
            // A full date is the longest a time gets.
            inner.created_at = "2020-09-30T12:00:00.000Z";
        }
        await route.fulfill({ response, json: statuses });
    });

    await page.goto("/");
    // Home shows a parent above its reply as well as on its own, and the first is the joined one.
    const article = page.getByRole("article").filter({ hasText: "The quoting post" }).first();
    const header = article.locator(".status-header");
    const quoteHead = article.locator(".status-compact-head");
    await expect(quoteHead).toBeVisible();
    await expect(header).toHaveClass(/--row\b/);

    const lone = page.getByRole("article").filter({ hasText: "The lone post" })
        .locator(".status-header");

    for (const line of [header, quoteHead, lone]) {
        expect((await timeIn(line)).beside).toBe(true);
    }

    await page.addStyleTag({ content: ":root { font-size: 125%; }" });

    // The bottom right corner of the name, above the time, whose target is taller than its line.
    const onName = await header.locator(".status-author__name").evaluate((name) => {
        name.scrollIntoView({ block: "center" });
        const { right, bottom } = name.getBoundingClientRect();

        return name.contains(document.elementFromPoint(right - 2, bottom - 2));
    });
    expect((await timeIn(header)).beside).toBe(false);
    expect(onName).toBe(true);

    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    for (const line of [header, quoteHead, lone]) {
        const { past, beside } = await timeIn(line);
        expect(past).toBeLessThanOrEqual(0.5);
        expect(beside).toBe(false);
    }
    expect(await article.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});

test("at large text a short time stays beside a long name, and loading rows are as tall", async ({ page }) => {
    await freshViewer(page);
    await post(page, await tokenOf(page), "The held post");
    await forgetLaunch(page);
    const release = await hold(page, /\/api\/v1\/timelines\/home/);
    await page.goto("/");
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });
    await expect(page.locator(".skeleton-post__header").first()).toBeVisible();
    // Read in one step in the page, as a locator can hold a row that the page has just replaced.
    const loading = await page.evaluate(() =>
        [...document.querySelectorAll(".skeleton-post__header")].map((header) => {
            const { height, right } = header.getBoundingClientRect();
            const bars = [...header.querySelectorAll(".skeleton-bar")];

            return {
                height,
                past: Math.max(...bars.map((bar) => bar.getBoundingClientRect().right - right)),
            };
        })
    );

    release();

    const header = page.getByRole("article").filter({ hasText: "The held post" })
        .locator(".status-header");
    await expect(header).toBeVisible();
    const name = header.locator(".status-author__name");
    expect(await name.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(0);
    expect((await timeIn(header)).beside).toBe(true);
    const height = await header.evaluate((e) => e.getBoundingClientRect().height);
    expect(loading.length).toBeGreaterThan(0);
    for (const row of loading) {
        expect(row.past).toBeLessThanOrEqual(0.5);
        expect(Math.abs(height - row.height)).toBeLessThan(1);
    }
});

for (const shape of ["stacked", "row"]) {
    test(`on a narrow phone a ${shape} post with markers and a full date keeps them inside, also at large text`, async ({ page }) => {
        await markedFits(page, shape === "row");
    });
}

const markedFits = async (page: Page, joined: boolean): Promise<void> => {
    await logIn(page, newUsername("narrow"));
    const token = await tokenOf(page);
    for (const [i, text] of ["The marked post", "The unmarked post", "The long name"].entries()) {
        const { id } = await post(page, token, text);
        if (joined) await post(page, token, `Answer ${i}`, { in_reply_to_id: id });
    }
    const acct = `${"a".repeat(40)}@${"long-".repeat(6)}domain.example`;
    await page.route(/\/api\/v1\/timelines\/home/, async (route) => {
        const response = await route.fetch();
        const statuses = await response.json();
        for (const [i, status] of statuses.entries()) {
            // A full date is the longest a time gets.
            status.created_at = "2020-09-30T12:00:00.000Z";
            // The app keeps one account per id, and these differ.
            status.account.id = `${status.account.id}-${i}`;
            status.account.display_name = "Name ".repeat(10);
            if (status.content.includes("The long name")) {
                // Local, so nothing is left between the name and the pencil.
                status.edited_at = "2020-10-01T12:00:00.000Z";
                continue;
            }
            status.account.acct = acct;
            if (status.content.includes("The marked post")) {
                status.visibility = "private";
                status.edited_at = "2020-10-01T12:00:00.000Z";
            }
        }
        await route.fulfill({ response, json: statuses });
    });

    await page.goto("/");
    // A parent is above its reply as well as on its own, and the first is the joined one.
    const article = (text: string) => page.getByRole("article").filter({ hasText: text }).first();
    const marked = article("The marked post");
    const header = marked.locator(".status-header");
    await expect(header).toHaveClass(joined ? /--row\b/ : /--stacked\b/);
    await expect(header.getByRole("img", { name: "Followers only" })).toBeVisible();
    await expect(header.getByRole("button", { name: "Edited, show history" })).toBeVisible();

    expect((await timeIn(header)).past).toBeLessThanOrEqual(0.5);
    const nameWidth = (text: string) =>
        article(text).locator(".status-author__name").evaluate((name) => name.clientWidth);
    expect(await nameWidth("The unmarked post"))
        .toBeGreaterThan(await nameWidth("The marked post"));
    const onName = await article("The long name").locator(".status-author__name")
        .evaluate((name) => {
            name.scrollIntoView({ block: "center" });
            const { right, top, height } = name.getBoundingClientRect();

            return name.contains(document.elementFromPoint(right - 2, top + height / 2));
        });
    expect(onName).toBe(true);
    expect(await overflows(page)).toEqual([]);

    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    expect((await timeIn(header)).past).toBeLessThanOrEqual(0.5);
    expect(await overflows(page)).toEqual([]);

    if (joined) {
        // The line from above ends at the row's padding, so the avatar starts there.
        const gap = await article("Answer 2").locator(".status__layout").evaluate((layout) => {
            const avatar = layout.querySelector(".status__avatar");
            const header = layout.querySelector(".status-header");
            if (avatar === null || header === null) throw new Error("The row has no header");
            const box = avatar.getBoundingClientRect();

            return {
                above: box.top - layout.getBoundingClientRect().top -
                    parseFloat(getComputedStyle(layout).paddingTop),
                taller: header.getBoundingClientRect().height - box.height,
            };
        });
        expect(gap.taller).toBeGreaterThan(8);
        expect(Math.abs(gap.above)).toBeLessThan(1);
    }
};

/** Where `article`'s parts start, and whether its handle is beside the name. */
const shapeOf = (
    article: Locator,
): Promise<Record<"avatar" | "name" | "text", number> & { oneRow: boolean }> =>
    article.evaluate((element) => {
        const box = (part: string) => {
            const found = element.querySelector(part);
            if (found === null) throw new Error(`There is no ${part}`);

            return found.getBoundingClientRect();
        };
        const name = box(".status-author__name");

        return {
            avatar: box(".status__avatar").left,
            name: name.left,
            text: box(".status-content p").left,
            oneRow: box(".status-author__handle").top < name.bottom,
        };
    });

test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("only a post joined to its reply keeps one header row and its text beside the avatar", async ({ page }) => {
        await logIn(page, newUsername("shapes"));
        const token = await tokenOf(page);
        const parent = await post(page, token, "The parent");
        await post(page, token, "The answer", { in_reply_to_id: parent.id });
        await post(page, token, "On its own");

        await page.goto("/");
        const article = (text: string) => page.getByRole("article").filter({ hasText: text });
        // Home shows the parent above its reply, and again on its own.
        await expect(article("The parent")).toHaveCount(2);
        await expect(article("On its own")).toBeVisible();

        const joined = await shapeOf(article("The parent").first());
        expect(joined.oneRow).toBe(true);
        expect(joined.text).toBeCloseTo(joined.name, 0);
        for (
            const post of [
                article("The answer"),
                article("The parent").last(),
                article("On its own"),
            ]
        ) {
            const stacked = await shapeOf(post);
            expect(stacked.oneRow).toBe(false);
            expect(stacked.text).toBeCloseTo(stacked.avatar, 0);
        }
    });

    test("whatever a stacked header holds stays inside its row", async ({ page }) => {
        await logIn(page, newUsername("edges"));
        const token = await tokenOf(page);
        const names = [
            "Name ".repeat(10),
            "N".repeat(40),
            "\u{1F98A}".repeat(30),
            "\u0645\u0631\u062D\u0628\u0627 ".repeat(8),
        ];
        for (const i of names.keys()) await post(page, token, `Edge ${i}`);
        await post(page, token, "Edge local", { visibility: "private" });
        await page.route(/\/api\/v1\/timelines\/home/, async (route) => {
            const response = await route.fetch();
            const statuses = await response.json();
            for (const [i, status] of statuses.entries()) {
                // The app keeps one account per id, and these differ.
                status.account.id = `${status.account.id}-${i}`;
                status.created_at = "2020-09-30T12:00:00.000Z";
                status.edited_at = "2020-10-01T12:00:00.000Z";
                status.visibility = "private";
                const index = names.findIndex((_, n) => status.content.includes(`Edge ${n}`));
                // The local one keeps its own handle, and has no domain chip.
                if (index === -1) continue;
                status.account.display_name = names[index];
                status.account.acct = index === 0
                    ? "ada@a-rather-long-domain.example"
                    : `${"a".repeat(40)}@${"long-".repeat(6)}domain.example`;
            }
            await route.fulfill({ response, json: statuses });
        });
        /** The parts of any header that end past it, and whether each time is beside its name. */
        const measure = () =>
            page.locator("article .status-header").evaluateAll((headers) =>
                headers.map((header) => {
                    const { left, right } = header.getBoundingClientRect();
                    const parts = [...header.querySelectorAll(
                        "[class*='__name'], [class*='__handle'], [class*='__domain'], .relative-time, [role='img'], button",
                    )];
                    const name = header.querySelector("[class*='__name']");
                    const time = header.querySelector(".relative-time");

                    return {
                        outside: parts.filter((part) => {
                            const box = part.getBoundingClientRect();

                            return box.left < left - 0.5 || box.right > right + 0.5;
                        }).map((part) => part.className.toString()),
                        beside: (time?.getBoundingClientRect().top ?? Infinity) <
                            (name?.getBoundingClientRect().bottom ?? 0),
                    };
                })
            );

        await page.goto("/");
        await expect(page.getByRole("article")).toHaveCount(5);

        const domain = page.getByRole("article").filter({ hasText: "Edge 0" })
            .locator(".status-author__domain-text");
        // The handle leaves it enough of the line to show in full.
        expect(await domain.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
        for (const header of await measure()) {
            expect(header).toEqual({ outside: [], beside: true });
        }

        await page.setViewportSize({ width: 320, height: 800 });
        await page.addStyleTag({ content: ":root { font-size: 200%; }" });

        for (const { outside } of await measure()) expect(outside).toEqual([]);
        // The domain leaves the handle room for its ellipsis.
        const handles = await page.locator("article .status-author__handle").evaluateAll((all) =>
            all.map((handle) => handle.clientWidth)
        );
        expect(Math.min(...handles)).toBeGreaterThan(20);
        expect(await overflows(page)).toEqual([]);
    });
});
