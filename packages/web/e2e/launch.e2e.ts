import type { Locator, Page } from "@playwright/test";
import {
    accountMenu,
    expect,
    finishLogin,
    logIn,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";
import { expectSaved, savedLaunch } from "./launch-fixtures.ts";
import { article, hold, HOME } from "./refresh.ts";

// The browser's line for each request these tests fail, and for a socket opened as its token goes.
test.use({
    // One pattern, as Playwright reads a two-item array as a value with its options.
    ignoredConsoleErrors: [/Failed to load resource|streaming' failed: HTTP Authentication failed/],
});

const CANT_CONNECT = "Can't connect. Posts may be out of date.";
const VERIFY = "/api/v1/accounts/verify_credentials";
const INSTANCE = "/api/v2/instance";
const SERVER = [`**${VERIFY}`, `**${HOME}*`, `**${INSTANCE}`];

const newText = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

const alerts = (page: Page): Locator => page.locator(".app-shell__alerts > div");
const notice = (page: Page): Locator => page.locator("#app-shell-error-connection");
const retryButton = (page: Page): Locator => alerts(page).getByRole("button", { name: "Retry" });

/** Logs in as a new account with a post on Home for each of `texts`, and waits for it to be saved. */
const saveHome = async (
    page: Page,
    ...texts: string[]
): Promise<{ username: string; token: string; ids: string[] }> => {
    const username = newUsername("launch");
    await logIn(page, username);
    const token = await tokenOf(page);
    const ids: string[] = [];
    for (const text of texts) {
        // Kept off the public timelines that other tests read.
        ids.push((await post(page, token, text, { visibility: "private" })).id);
    }
    await page.goto("/");
    await expectSaved(page, ...texts);

    return { username, token, ids };
};

/** Holds what a launch asks the server for, until the returned function is called. */
const holdServer = async (page: Page): Promise<() => void> => {
    const releases = await Promise.all(SERVER.map((glob) => hold(page, glob)));

    return () => releases.forEach((release) => release());
};

/**
 * Reloads with the server out of reach, live socket included, and waits for the account's check to
 * give up. The returned function lets the requests through again, but not the socket.
 */
const reloadUnreached = async (
    page: Page,
    { socket }: { socket: () => boolean } = { socket: () => false },
): Promise<() => Promise<void>> => {
    await page.routeWebSocket(/\/api\/v1\/streaming/, (route) => {
        if (socket()) route.connectToServer();
        else void route.close();
    });
    for (const glob of SERVER) await page.route(glob, (route) => route.abort());
    let failed = 0;
    page.on("requestfailed", (request) => {
        if (new URL(request.url()).pathname === VERIFY) failed++;
    });

    await page.reload();
    // The check is tried three times, seconds apart.
    await expect.poll(() => failed, { timeout: 10_000 }).toBe(3);

    return async () => {
        for (const glob of SERVER) await page.unroute(glob);
    };
};

test("shows the saved account, nav and posts before the server answers", async ({ page }) => {
    const text = newText("saved");
    const { username } = await saveHome(page, text);
    const release = await holdServer(page);

    await page.reload();

    await expect(accountMenu(page, username)).toBeVisible();
    const banner = page.getByRole("banner");
    await expect(banner.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(banner.getByRole("link", { name: "Notifications" })).toBeVisible();
    await expect(article(page, text)).toBeVisible();

    const answered = [VERIFY, HOME, INSTANCE].map((path) =>
        page.waitForResponse((response) => new URL(response.url()).pathname === path)
    );
    release();
    await Promise.all(answered);

    await expect(accountMenu(page, username)).toBeVisible();
    await expect(article(page, text)).toHaveCount(1);
    await expect(alerts(page)).toHaveCount(0);
});

test("brings the saved posts up to date with what happened while away", async ({ page }) => {
    const [kept, edited, deleted] = [newText("kept"), newText("edited"), newText("deleted")];
    const { token, ids } = await saveHome(page, kept, edited, deleted);
    await page.goto("about:blank");
    const headers = { Authorization: `Bearer ${token}` };
    const changed = newText("changed");
    const update = await page.request.put(`/api/v1/statuses/${ids[1]}`, {
        headers,
        data: { status: changed },
    });
    expect(update.ok(), await update.text()).toBe(true);
    const removal = await page.request.delete(`/api/v1/statuses/${ids[2]}`, { headers });
    expect(removal.ok(), await removal.text()).toBe(true);
    const added = newText("added");
    await post(page, token, added, { visibility: "private" });
    const release = await holdServer(page);
    await page.goto("/");
    await expect(article(page, edited)).toBeVisible();
    await expect(article(page, deleted)).toBeVisible();

    release();

    await expect(page.getByRole("article").first()).toContainText(added);
    await expect(article(page, changed)).toBeVisible();
    await expect(article(page, edited)).toHaveCount(0);
    await expect(article(page, deleted)).toHaveCount(0);
    await expect(article(page, kept)).toHaveCount(1);
});

test.describe("when scrolled down", () => {
    test.use({ viewport: { width: 1024, height: 500 } });

    test("holds a post made while away behind the new posts pill", async ({ page }) => {
        const texts = Array.from({ length: 10 }, (_, i) => newText(`filler ${i}`));
        const { token } = await saveHome(page, ...texts);
        await page.goto("about:blank");
        const added = newText("added");
        await post(page, token, added, { visibility: "private" });
        const release = await holdServer(page);
        await page.goto("/");
        await expect(page.locator(".timeline__item")).toHaveCount(10);
        await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");
        await expect.poll(() => page.evaluate("window.scrollY")).toBeGreaterThan(100);
        // The app learns the scroll position from a scroll event, which fires on the next frame.
        await page.evaluate(
            "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))",
        );

        release();

        await expect(page.getByRole("button", { name: "1 new post" })).toBeVisible();
        await expect(article(page, added)).toHaveCount(0);
    });
});

test.describe("when the server can't be reached", () => {
    test("shows one notice in place of the errors, over the saved posts", async ({ page }) => {
        const text = newText("saved");
        await saveHome(page, text);

        await reloadUnreached(page);

        await expect(notice(page)).toHaveText(CANT_CONNECT);
        await expect(alerts(page)).toHaveCount(1);
        await expect(retryButton(page)).toHaveCount(1);
        await expect(page.getByText(/Couldn't load/)).toHaveCount(0);
        await expect(article(page, text)).toBeVisible();
    });

    test("shows only the notice over a saved Home without posts", async ({ page }) => {
        await saveHome(page);
        await expect.poll(async () => (await savedLaunch(page))?.home, { timeout: 10_000 })
            .toEqual([]);

        await reloadUnreached(page);

        await expect(notice(page)).toHaveText(CANT_CONNECT);
        await expect(page.getByText(/^Nothing here yet/)).toBeVisible();
        await expect(page.getByText("Couldn't load posts.")).toHaveCount(0);
    });

    for (const width of [320, 390]) {
        test(`fits the notice on a ${width}px screen at 200% text size`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await saveHome(page, newText("saved"));
            await reloadUnreached(page);

            await page.addStyleTag({ content: ":root { font-size: 200%; }" });

            const box = page.locator(".app-shell__alerts .list-notice");
            const inside = await box.evaluate((node) => {
                const style = getComputedStyle(node);
                const { left, right } = node.getBoundingClientRect();
                const end = right - parseFloat(style.paddingRight);
                const parts = [...node.querySelectorAll("p, button")];

                return left >= 0 && right <= document.documentElement.clientWidth &&
                    parts.every((part) => part.getBoundingClientRect().right <= end + 0.5) &&
                    parts.every((part) => part.scrollWidth <= part.clientWidth);
            });
            expect(inside).toBe(true);
        });
    }

    test("asks for no older posts by itself", async ({ page }) => {
        const text = newText("saved");
        await saveHome(page, text);
        let older = 0;
        page.on("request", (request) => {
            const { pathname, searchParams } = new URL(request.url());
            if (pathname === HOME && searchParams.has("max_id")) older++;
        });

        await reloadUnreached(page);

        await expect(article(page, text)).toBeVisible();
        expect(older).toBe(0);
    });

    test("removes the notice once the browser is online again", async ({ page }) => {
        const text = newText("saved");
        await saveHome(page, text);
        const restore = await reloadUnreached(page);
        await expect(notice(page)).toBeVisible();
        await restore();

        await page.evaluate(() => dispatchEvent(new Event("online")));

        await expect(alerts(page)).toHaveCount(0);
        await expect(article(page, text)).toBeVisible();
    });

    test("removes the notice once the live socket opens", async ({ page }) => {
        await saveHome(page, newText("saved"));
        let socket = false;
        const restore = await reloadUnreached(page, { socket: () => socket });
        await expect(notice(page)).toBeVisible();
        await restore();

        socket = true;
        // Makes the socket reconnect now, without the `online` event that also retries.
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

        await expect(alerts(page)).toHaveCount(0, { timeout: 15_000 });
    });

    test("checks again with Retry", async ({ page }) => {
        const text = newText("saved");
        await saveHome(page, text);
        const restore = await reloadUnreached(page);
        await restore();

        await retryButton(page).click();

        await expect(alerts(page)).toHaveCount(0);
        await expect(article(page, text)).toBeVisible();
    });

    test("stays one calm notice until the instance answers too, then says so", async ({ page }) => {
        await saveHome(page, newText("saved"));
        const restore = await reloadUnreached(page);
        await restore();
        const release = await hold(page, `**${INSTANCE}`);
        const checked = page.waitForResponse((response) =>
            new URL(response.url()).pathname === VERIFY
        );

        await retryButton(page).click();
        await checked;

        await expect(alerts(page).getByRole("button")).toHaveText("Retrying…");
        await expect(alerts(page)).toHaveCount(1);
        await expect(alerts(page).getByRole("alert")).toHaveCount(0);

        release();

        await expect(alerts(page)).toHaveCount(0);
        await expect(page.getByRole("status").filter({ hasText: "Connected." })).toHaveCount(1);
    });

    test("moves focus from Retry to the main content when the notice goes", async ({ page }) => {
        await saveHome(page, newText("saved"));
        const restore = await reloadUnreached(page);
        await restore();
        await retryButton(page).focus();

        await page.keyboard.press("Enter");

        await expect(notice(page)).toHaveCount(0);
        await expect(page.locator("#main")).toBeFocused();
    });
});

test("shows the server's error, not the notice, when the account check is refused", async ({ page }) => {
    const text = newText("saved");
    await saveHome(page, text);
    await page.route(
        `**${VERIFY}`,
        (route) => route.fulfill({ status: 403, json: { error: "This account is suspended" } }),
    );

    await page.reload();

    // A refusal that isn't a 401 is tried three times before it shows.
    await expect(alerts(page).filter({ hasText: "This account is suspended" }))
        .toBeVisible({ timeout: 10_000 });
    await expect(notice(page)).toHaveCount(0);
});

test("logging out deletes the saved launch", async ({ page }) => {
    const { username } = await saveHome(page, newText("saved"));

    await accountMenu(page, username).click();
    await page.getByRole("menuitem", { name: "Log out" }).click();

    await expect.poll(() => savedLaunch(page)).toBeUndefined();
});

test("switching accounts replaces the first account's saved launch", async ({ page }) => {
    const text = newText("first");
    const { username: first } = await saveHome(page, text);
    const second = newUsername("second");
    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);
    await expect.poll(async () => (await savedLaunch(page))?.account.username, { timeout: 10_000 })
        .toBe(second);
    const release = await hold(page, `**${HOME}*`);

    await accountMenu(page, second).click();
    await page.getByRole("menuitem", { name: `Switch to @${first}` }).click();

    // Gone at once, while the first account's Home has yet to answer.
    await expect.poll(() => savedLaunch(page)).toBeUndefined();

    release();

    await expectSaved(page, text);
    expect((await savedLaunch(page))?.account.username).toBe(first);
});

test("a refused token deletes the saved launch and shows the logged-out page", async ({ page }) => {
    const text = newText("saved");
    const { username } = await saveHome(page, text);
    await page.route(
        `**${VERIFY}`,
        (route) => route.fulfill({ status: 401, json: { error: "The access token is invalid" } }),
    );

    await page.reload();

    await expect(page.locator("header.side-nav").getByRole("button", { name: "Log in" }))
        .toBeVisible();
    await expect(accountMenu(page, username)).toHaveCount(0);
    await expect(article(page, text)).toHaveCount(0);
    await expect.poll(() => savedLaunch(page)).toBeUndefined();
});

test.describe("for a logged-out visitor", () => {
    test("saves no launch", async ({ page }) => {
        await page.clock.install();
        await page.goto("/");
        await expect(page.locator("header.side-nav").getByRole("button", { name: "Log in" }))
            .toBeVisible();
        await page.waitForLoadState("networkidle");

        // Past the delay before a save.
        await page.clock.fastForward(5000);

        expect(await savedLaunch(page)).toBeUndefined();
    });

    test("shows the instance's error, not the notice, when it can't be loaded", async ({ page }) => {
        await page.route(`**${INSTANCE}`, (route) => route.abort());

        await page.goto("/");

        await expect(alerts(page).filter({ hasText: "Couldn't load the instance" })).toBeVisible();
        await expect(notice(page)).toHaveCount(0);
    });
});

const brokenStores = [
    {
        name: "throws",
        script: () => {
            indexedDB.open = () => {
                Object.assign(globalThis, { storeAsked: true });
                throw new Error("No database");
            };
        },
    },
    {
        name: "never answers",
        script: () => {
            indexedDB.open = () => {
                Object.assign(globalThis, { storeAsked: true });

                return new EventTarget() as IDBOpenDBRequest;
            };
        },
    },
];

for (const { name, script } of brokenStores) {
    test(`launches from the server when the store ${name}`, async ({ page }) => {
        const text = newText("saved");
        const { username } = await saveHome(page, text);
        await page.addInitScript(script);

        await page.reload();

        await expect(accountMenu(page, username)).toBeVisible();
        await expect(article(page, text)).toBeVisible();
        await expect(alerts(page)).toHaveCount(0);
        expect(await page.evaluate(() => "storeAsked" in globalThis)).toBe(true);
    });
}
