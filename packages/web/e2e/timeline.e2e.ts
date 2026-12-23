import type { Page } from "@playwright/test";
import {
    closeToVisitors,
    expect,
    finishLogin,
    holdLookups,
    logIn,
    newUsername,
    post,
    recordParent,
    test,
    tokenOf,
} from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";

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
        await expect(page.locator(".timeline__item")).toHaveCount(10);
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

test.describe("with a long Home", () => {
    test.use({ viewport: { width: 1024, height: 600 } });

    test("leaves far posts empty, and going back restores the scroll position and the post", async ({ page }) => {
        await logIn(page, newUsername("long"));
        const token = await tokenOf(page);
        await Promise.all(
            Array.from(
                { length: 60 },
                (_, i) => post(page, token, newText(`long ${i}`), { visibility: "unlisted" }),
            ),
        );
        await page.goto("/");
        const rows = page.locator(".timeline__item");
        await expect.poll(async () => {
            await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");

            return await rows.count();
        }).toBe(60);

        await page.evaluate("window.scrollTo(0, (document.body.scrollHeight - innerHeight) / 2)");
        const inView = () =>
            page.evaluate(() =>
                [...document.querySelectorAll<HTMLElement>(".timeline__item [data-post]")]
                    .find((layout) => {
                        const { top, bottom } = layout.getBoundingClientRect();

                        return top >= 0 && bottom <= innerHeight;
                    })?.dataset.post ?? ""
            );
        await expect.poll(inView).not.toBe("");
        const id = await inView();
        const before = await page.evaluate(() => globalThis.scrollY);

        await expect(rows.first().locator("article")).toHaveCount(0);
        await expect(rows.last().locator("article")).toHaveCount(0);
        await expect(page.locator(`[data-post="${id}"]`)).toBeInViewport();
        expect(await page.getByRole("article").count()).toBeLessThan(40);

        await page.locator(`[data-post="${id}"]`).getByRole("link", { name: /, posted / })
            .first().click();
        await expect(page).toHaveURL(new RegExp(`/${id}$`));
        await page.goBack();
        await expect(page).toHaveURL(/\/$/);

        await expect(page.locator(`[data-post="${id}"]`)).toBeInViewport();
        await expect.poll(async () =>
            Math.abs(await page.evaluate(() => globalThis.scrollY) - before)
        )
            .toBeLessThanOrEqual(4);
        await expect(rows.first().locator("article")).toHaveCount(0);
    });

    test("a content warning opened stays open when its post goes far off screen and comes back", async ({ page }) => {
        await logIn(page, newUsername("warned"));
        const token = await tokenOf(page);
        await Promise.all(
            Array.from(
                { length: 40 },
                (_, i) => post(page, token, newText(`below ${i}`), { visibility: "unlisted" }),
            ),
        );
        await post(page, token, newText("behind"), { spoiler_text: "A warning" });
        await page.goto("/");
        const rows = page.locator(".timeline__item");
        await rows.first().getByRole("button", { name: "Show post" }).click();
        // A row holding focus stays shown.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

        await expect.poll(async () => {
            await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");

            return await rows.count();
        }).toBe(41);
        await expect(rows.first().locator("article")).toHaveCount(0);
        await page.evaluate("window.scrollTo(0, 0)");

        await expect(rows.first().getByRole("button", { name: "Hide post" })).toBeVisible();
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
    // The open Home may have saved the parent already.
    await forgetLaunch(page);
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
        { name: "Like", on: ", 1 like" },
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
            // Without the saved launch, only the server can say the button is on.
            await forgetLaunch(page);
            await page.goto("/");
            await expect(button).toHaveAttribute("aria-pressed", "true");

            await button.click();

            await expect(button).toHaveAttribute("aria-pressed", "false");
            await forgetLaunch(page);
            await page.goto("/");
            await expect(button).toHaveAttribute("aria-pressed", "false");
        });
    }

    test.describe("when the server refuses", () => {
        // The browser logs a failed request itself, and the app logs nothing.
        test.use({ ignoredConsoleErrors: [/status of 500/] });

        test("rolls back a like the server refuses and shows a toast", async ({ page }) => {
            await logIn(page, newUsername("fail"));
            const text = newText("rollback");
            await post(page, await tokenOf(page), text);
            await page.goto("/");
            await page.route(
                "**/api/v1/statuses/*/favourite",
                (route) => route.fulfill({ status: 500 }),
            );
            const button = page.getByRole("article").filter({ hasText: text })
                .getByRole("button", { name: /^Like/ });

            await button.click();

            await expect(page.getByRole("alert")).toContainText(
                "Couldn't like this post. Try again.",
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
    await expect(page.locator("p.timeline-name")).toHaveText(`#${tag}`);
    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
});

test.describe("a tag nobody has used", () => {
    // The server sends the app with a 404 for it, which the browser logs.
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("has an empty page that says what shows up there", async ({ page }) => {
        await logIn(page, newUsername("notag"));
        const tag = `e2e${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;

        await page.goto(`/tags/${tag}`);

        const main = page.getByRole("main");
        await expect(main.getByText("No posts yet")).toBeVisible();
        await expect(main.getByText(`Posts with #${tag} show up here.`)).toBeVisible();
    });
});

for (const width of [320, 390, 1280]) {
    test(`a count doesn't move the action icons after it at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await logIn(page, newUsername("counts"));
        const token = await tokenOf(page);
        const plain = await post(page, token, "Without counts");
        const counted = await post(page, token, "With counts");
        await page.route(
            (url) => url.pathname === "/api/v1/timelines/home",
            async (route) => {
                const statuses = await (await route.fetch()).json();
                const counts = { replies_count: 3, reblogs_count: 12, favourites_count: 128 };

                await route.fulfill({
                    json: statuses.map((status: { id: string }) =>
                        status.id === counted.id ? { ...status, ...counts } : status
                    ),
                });
            },
        );

        await page.goto("/");
        const icons = (id: string) =>
            page.getByRole("article").filter({ has: page.locator(`a[href*="${id}"]`) })
                .locator(".status-actions").evaluate((bar) =>
                    [...bar.querySelectorAll(
                        "button > svg, button > span > svg, button > span > span > svg",
                    )]
                        .map((icon) => Math.round(icon.getBoundingClientRect().left))
                );
        await expect(page.getByRole("button", { name: /128 likes/ })).toBeVisible();

        const withCounts = await icons(counted.id);
        expect(withCounts).toHaveLength(4);
        expect(withCounts).toEqual(await icons(plain.id));
    });
}

test("shows the local feed and welcome to a signed-out visitor", async ({ page, browser }) => {
    await logIn(page, newUsername("anon"));
    const text = newText("public");
    await post(page, await tokenOf(page), text);

    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto("/");

    const article = visitor.getByRole("article").filter({ hasText: text });
    await expect(article).toBeVisible();
    const login = visitor.getByRole("main").getByRole("button", { name: "Log in" });
    const mark = visitor.locator(".welcome .brand-mark");
    await expect(login).toHaveCount(1);
    await expect(mark).toBeHidden();
    await expect(visitor.locator("header.side-nav").getByRole("button", { name: "Log in" }))
        .toBeVisible();
    for (const name of [/^Like/, /^Boost/, /^Bookmark/]) {
        await expect(article.getByRole("button", { name })).toBeDisabled();
    }

    await visitor.setViewportSize({ width: 390, height: 800 });
    await expect(login).toHaveCount(0);
    await expect(mark).toBeVisible();
    // A line divides the welcome from the posts.
    await expect(visitor.locator(".feed-list__list > *").first())
        .not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");

    await context.close();
});

test("the welcome's Log in button comes back to the welcome's page", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
    await finishLogin(page, newUsername("welcomed"));

    await expect(page).toHaveURL((url) => url.pathname === "/");
});

for (const width of [1280, 390]) {
    test(`a server that hides its posts welcomes visitors in the middle at ${width} wide`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await closeToVisitors(page);

        await page.goto("/");

        const main = page.getByRole("main");
        await expect(main.getByText("This server only shows posts to people who are logged in."))
            .toBeVisible();
        await expect(main.getByRole("button", { name: "Log in" })).toBeVisible();
        await expect(main.locator(".welcome .brand-mark")).toBeVisible();
        // The hidden heading says it too, in a box a pixel wide.
        await expect.poll(() =>
            page.getByText(/^Welcome to /).evaluateAll((found) =>
                found.filter((element) => element.getBoundingClientRect().width > 1).length
            )
        ).toBe(1);
        await expect(async () => {
            const sheet = await main.locator(".sheet").boundingBox();
            const welcome = await main.locator(".welcome").boundingBox();
            const middle = (box: typeof sheet): number =>
                (box?.y ?? NaN) + (box?.height ?? NaN) / 2;

            // The sheet's bottom padding is up to 16px more than its top's.
            expect(Math.abs(middle(welcome) - middle(sheet))).toBeLessThanOrEqual(8.5);
        }).toPass({ timeout: 5000 });
    });
}

/** Changes what the server says about itself. */
const describeAs = async (
    page: Page,
    changes: { title?: string; description?: string; icon?: [] },
): Promise<void> => {
    await page.route("**/api/v2/instance", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...await response.json(), ...changes } });
    });
};

test("the welcome keeps the description's line breaks", async ({ page }) => {
    const description = "First line\nSecond line\n\nFourth line";
    await describeAs(page, { description });

    await page.goto("/");

    const text = page.locator(".welcome__text");
    await expect(text).toContainText("Fourth line");
    expect(await text.innerText()).toBe(description);
});

test("the welcome shows a description that looks like HTML as it is", async ({ page }) => {
    await describeAs(page, { description: "<b>hi</b>" });

    await page.goto("/");

    const text = page.locator(".welcome__text");
    await expect(text).toHaveText("<b>hi</b>");
    await expect(text.locator("b")).toHaveCount(0);
});

test("the welcome has its own line for a server without a description", async ({ page }) => {
    await describeAs(page, { description: "" });

    await page.goto("/");

    await expect(page.locator(".welcome__text")).toHaveText("Posts from people on this server.");
});

test("a server that hides its posts and has no description shows only the note", async ({ page }) => {
    await page.route("**/api/v2/instance", async (route) => {
        const response = await route.fetch();
        const instance = await response.json();
        instance.description = "";
        instance.configuration.permissions.anonymous = [];
        await route.fulfill({ response, json: instance });
    });

    await page.goto("/");

    await expect(page.locator(".welcome__note")).toBeVisible();
    await expect(page.locator(".welcome__text")).toHaveCount(0);
});

test("the welcome's letter tile shows a whole emoji", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await describeAs(page, { title: "🦊 Den", icon: [] });

    await page.goto("/");

    await expect(page.locator(".welcome .brand-mark")).toHaveText("🦊");
});

test("the welcome fits long words at 320px with text twice the size", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const word = "a".repeat(80);
    await describeAs(page, { title: word, description: word });
    await page.goto("/");

    await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%"));

    await expect(page.locator(".welcome__text")).toHaveText(word);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
    );
});

test("switching tabs keeps where Home was scrolled to", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await logIn(page, newUsername("tabs"));
    const token = await tokenOf(page);
    for (let i = 0; i < 8; i++) {
        await post(page, token, newText(`long ${i} ${"words ".repeat(40)}`));
    }
    await page.goto("/");
    await expect(page.getByRole("article").filter({ hasText: "long 7" })).toBeVisible();
    // Rows far from the view are empty boxes, so the page's height says all eight are in.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight))
        .toBeGreaterThan(2500);
    // Mid-feed, since the footer at the end changes height as older posts load.
    await page.evaluate(() => globalThis.scrollTo({ top: 1200, behavior: "instant" }));
    const scrollY = (): Promise<number> => page.evaluate(() => globalThis.scrollY);
    const scrolled = await scrollY();
    expect(scrolled).toBe(1200);
    const tabs = page.getByRole("navigation", { name: "Main" });

    await tabs.getByRole("link", { name: "Explore" }).click();
    await expect(page).toHaveURL(/\/explore/);
    await expect.poll(scrollY).toBe(0);
    await tabs.getByRole("link", { name: "Home" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect.poll(scrollY).toBe(scrolled);

    await tabs.getByRole("link", { name: "Home" }).click();

    await expect.poll(scrollY).toBe(0);
    await expect(page).toHaveURL(/\/$/);
});

/** Resolves once `count` live updates containing `text` reach the page. Call before navigating. */
const updates = (page: Page, text: string, count: number): Promise<void> =>
    new Promise((resolve) => {
        let seen = 0;
        page.on("websocket", (socket) =>
            socket.on("framereceived", ({ payload }) => {
                const message = JSON.parse(String(payload));
                if (message.event !== "update" || !String(message.payload).includes(text)) return;
                if (++seen === count) resolve();
            }));
    });

test("going back holds posts that arrived meanwhile, and the post read stays put", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await logIn(page, newUsername("held-back"));
    const token = await tokenOf(page);
    await Promise.all(
        Array.from({ length: 30 }, (_, i) => post(page, token, newText(`long ${i}`))),
    );
    const meanwhile = newText("meanwhile");
    const ready = subscribed(page, "user");
    const arrived = updates(page, meanwhile, 3);
    await page.goto("/");
    const rows = page.locator(".timeline__item");
    await expect.poll(async () => {
        await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");

        return await rows.count();
    }).toBe(30);
    await ready;
    // Without the browser's scroll anchoring, posts let in above would move it.
    await page.addStyleTag({ content: "* { overflow-anchor: none !important; }" });
    await page.evaluate("window.scrollTo(0, (document.body.scrollHeight - innerHeight) / 2)");
    // The feed lays out the rows it shows after the scroll event, a frame later.
    await page.evaluate(
        "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))",
    );
    const id = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".timeline__item [data-post]")]
            .find((layout) => {
                const { top } = layout.getBoundingClientRect();

                return top >= 0 && top < innerHeight / 2;
            })?.dataset.post ?? ""
    );
    expect(id).not.toBe("");
    const top = () =>
        page.evaluate(
            (id) => document.querySelector(`[data-post="${id}"]`)?.getBoundingClientRect().top,
            id,
        );
    const before = await top();

    await page.locator(`[data-post="${id}"] .status-content__text`).click();
    await expect(page).toHaveURL(new RegExp(`/${id}$`));
    for (let i = 0; i < 3; i++) await post(page, token, `${meanwhile} ${i}`);
    await arrived;
    await page.goBack();

    await expect(page.getByRole("button", { name: "3 new posts" })).toBeVisible();
    expect(await top()).toBe(before);
    await expect(rows).toHaveCount(30);
});

test("a boost line opens the booster's profile", async ({ page, browser }) => {
    await logIn(page, newUsername("viewer"));
    const text = newText("boosted along");
    await post(page, await tokenOf(page), text);
    const other = await browser.newPage();
    const name = newUsername("booster");
    await logIn(other, name);
    const headers = { Authorization: `Bearer ${await tokenOf(other)}` };
    const { id } = await (await other.request.get(
        `/api/v1/accounts/lookup?acct=${name}`,
    )).json();
    expect((await page.request.post(`/api/v1/accounts/${id}/follow`, {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    })).ok()).toBe(true);
    const own = await page.request.get(`/api/v1/timelines/home`, {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    const { id: postId } = (await own.json())[0];
    expect((await other.request.post(`/api/v1/statuses/${postId}/reblog`, { headers })).ok())
        .toBe(true);
    await other.close();

    await page.goto("/");
    await page.getByRole("link", { name: `${name} boosted`, exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/@${name}$`));
});

test.describe("a tag's address", () => {
    // The server answers it with the app and a 404.
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("a very long tag wraps in the desktop's name row", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        const tag = "long".repeat(40);

        await page.goto(`/tags/${tag}`);

        const name = page.locator("p.timeline-name");
        await expect(name).toHaveText(`#${tag}`);
        expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
        expect(await name.evaluate((element) => element.clientHeight)).toBeGreaterThan(44);
    });
});
