import type { Page } from "@playwright/test";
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

/** Resolves once the page subscribes to `stream`, so posts made after it arrive. Call before navigating. */
const subscribed = (page: Page, stream: string): Promise<void> =>
    new Promise((resolve) => {
        page.on("websocket", (socket) =>
            socket.on("framesent", ({ payload }) => {
                const message = JSON.parse(String(payload));
                if (message.type === "subscribe" && message.stream === stream) resolve();
            }));
    });

const newText = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

test("shows a status posted before Home was opened", async ({ page }) => {
    await logIn(page, newUsername("home"));
    const text = newText("before");
    await post(page, await tokenOf(page), text);

    await page.goto("/");

    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
});

test("puts a live post at the top of Home without a reload", async ({ page }) => {
    await logIn(page, newUsername("live"));
    const token = await tokenOf(page);
    await post(page, token, newText("first"));
    const ready = subscribed(page, "user");
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(1);
    await ready;

    const text = newText("live");
    await post(page, token, text);

    await expect(page.getByRole("article").first()).toContainText(text);
});

test.describe("when scrolled down", () => {
    test.use({ viewport: { width: 1024, height: 500 } });

    test("holds a live post behind a button until it is clicked", async ({ page }) => {
        await logIn(page, newUsername("pill"));
        const token = await tokenOf(page);
        for (let i = 0; i < 10; i++) await post(page, token, newText(`filler ${i}`));
        const ready = subscribed(page, "user");
        await page.goto("/");
        await expect(page.getByRole("article")).toHaveCount(10);
        await ready;
        await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");
        await expect.poll(() => page.evaluate("window.scrollY")).toBeGreaterThan(100);
        // The app learns the scroll position from a scroll event, which fires on the next frame.
        await page.evaluate(
            "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))",
        );

        const text = newText("held");
        await post(page, token, text);

        const pill = page.getByRole("button", { name: "1 new post" });
        await expect(pill).toBeVisible();
        await expect(page.getByRole("article").filter({ hasText: text })).toHaveCount(0);

        await pill.click();

        await expect(pill).toHaveCount(0);
        await expect(page.getByRole("article").first()).toContainText(text);
        await expect.poll(() => page.evaluate("window.scrollY")).toBeLessThanOrEqual(8);
    });
});

test("a parent that arrives late above a boosted reply grows in and the reply only moves down", async ({ page, browser }) => {
    await logIn(page, newUsername("viewer"));
    const token = await tokenOf(page);
    const as = async (prefix: string) => {
        const other = await browser.newPage();
        await logIn(other, newUsername(prefix));
        const headers = { Authorization: `Bearer ${await tokenOf(other)}` };

        return { other, headers, token: await tokenOf(other) };
    };
    const author = await as("yara");
    const parent = await post(author.other, author.token, "The parent");
    const replier = await as("xavi");
    const reply = await post(replier.other, replier.token, "The reply", {
        in_reply_to_id: parent.id,
    });
    const booster = await as("mira");
    const { id } = await (await booster.other.request.get("/api/v1/accounts/verify_credentials", {
        headers: booster.headers,
    })).json();
    expect((await page.request.post(`/api/v1/accounts/${id}/follow`, {
        headers: { Authorization: `Bearer ${token}` },
    })).ok()).toBe(true);
    expect((await booster.other.request.post(`/api/v1/statuses/${reply.id}/reblog`, {
        headers: booster.headers,
    })).ok()).toBe(true);
    for (const { other } of [author, replier, booster]) await other.close();
    const release = await holdLookups(page);

    await page.goto("/");
    const article = page.getByRole("article").filter({ hasText: "The reply" });
    await expect(article).toBeVisible();
    await expect(article.getByText("boosted")).toBeVisible();
    const seen = await recordParent(page, "The reply");
    const before = await article.locator(".status__main").evaluate((element) =>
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
    await expect(page.locator(".thread-status__parent").getByText("boosted")).toBeVisible();
    await expect(article.getByText("boosted")).toHaveCount(0);
});

test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("a long line of code scrolls in its block, not the page", async ({ page }) => {
        await logIn(page, newUsername("coder"));
        await post(page, await tokenOf(page), `\`\`\`\n${"long ".repeat(40)}\n\`\`\``, {
            content_type: "text/markdown",
        });

        await page.goto("/");
        const code = page.getByRole("article").locator("pre");
        await expect(code).toBeVisible();

        expect(await code.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
        expect(
            await page.evaluate(() =>
                document.documentElement.scrollWidth <= globalThis.innerWidth
            ),
        ).toBe(true);
    });
});

test.describe("actions", () => {
    const actions = [
        { name: "Favourite", on: ", 1 favourite" },
        { name: "Boost", on: ", 1 boost" },
        { name: "Bookmark", on: "" },
    ];

    for (const action of actions) {
        test(`turns ${action.name.toLowerCase()} on and off`, async ({ page }) => {
            const username = newUsername("act");
            await logIn(page, username);
            const text = newText(action.name);
            const label = `${action.name} post by ${username}`;
            await post(page, await tokenOf(page), text);
            await page.goto("/");
            const article = page.getByRole("article").filter({ hasText: text });
            // A boost shows twice once reloaded, as the boost and as the post.
            const button = article.getByRole("button", { name: new RegExp(`^${label}`) }).first();
            await expect(button).toHaveAttribute("aria-pressed", "false");
            await expect(button).toHaveAccessibleName(label);

            await button.click();

            await expect(button).toHaveAttribute("aria-pressed", "true");
            await expect(button).toHaveAccessibleName(label + action.on);
            await page.reload();
            await expect(button).toHaveAttribute("aria-pressed", "true");

            await button.click();

            await expect(button).toHaveAttribute("aria-pressed", "false");
            await page.reload();
            await expect(button).toHaveAttribute("aria-pressed", "false");
        });
    }

    test.describe("when the server refuses", () => {
        // The browser logs a failed request itself, and the app logs nothing.
        test.use({ ignoredConsoleErrors: [/status of 500/] });

        test("rolls back a favourite the server refuses and shows a toast", async ({ page }) => {
            await logIn(page, newUsername("fail"));
            const text = newText("rollback");
            await post(page, await tokenOf(page), text);
            await page.goto("/");
            await page.route(
                "**/api/v1/statuses/*/favourite",
                (route) => route.fulfill({ status: 500 }),
            );
            const button = page.getByRole("article").filter({ hasText: text })
                .getByRole("button", { name: /^Favourite/ });

            await button.click();

            await expect(page.getByRole("alert")).toContainText(
                "Couldn't favourite this post. Try again.",
            );
            await expect(button).toHaveAttribute("aria-pressed", "false");
        });
    });
});

test.describe("explore", () => {
    test("shows local and federated public posts, and live ones", async ({ page }) => {
        await logIn(page, newUsername("explore"));
        const token = await tokenOf(page);
        const text = newText("explore");
        await post(page, token, text);

        await page.goto("/explore");
        await expect(page).toHaveURL(/\/explore\/local$/);
        await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();

        await page.goto("/explore/federated");
        await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();

        const ready = subscribed(page, "public:local");
        await page.goto("/explore/local");
        await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
        await ready;
        const live = newText("explore live");
        await post(page, token, live);
        await expect(page.getByRole("article").filter({ hasText: live })).toBeVisible();
    });
});

test("shows a tag page with its heading and posts", async ({ page }) => {
    await logIn(page, newUsername("tag"));
    const tag = `e2e${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const text = `tagged #${tag}`;
    await post(page, await tokenOf(page), text);

    await page.goto(`/tags/${tag}`);

    // The page's visible heading is a decorative paragraph, so the post's own link doesn't match.
    await expect(page.locator("p.tag-header")).toHaveText(`#${tag}`);
    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
});

test("shows the local feed and welcome box to a signed-out visitor", async ({ page, browser }) => {
    await logIn(page, newUsername("anon"));
    const text = newText("public");
    await post(page, await tokenOf(page), text);

    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto("/");

    const article = visitor.getByRole("article").filter({ hasText: text });
    await expect(article).toBeVisible();
    await expect(visitor.getByRole("main").getByRole("button", { name: "Log in" })).toHaveCount(0);
    await expect(visitor.locator("header.side-nav").getByRole("button", { name: "Log in" }))
        .toBeVisible();
    for (const name of [/^Favourite/, /^Boost/, /^Bookmark/]) {
        await expect(article.getByRole("button", { name })).toBeDisabled();
    }

    await context.close();
});
