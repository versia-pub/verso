import type { Page } from "@playwright/test";
import { HOLD } from "../src/lib/ui/pull-refresh.ts";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import {
    article,
    counted,
    expectAtRest,
    hold,
    HOME,
    indicator,
    openHome,
    openLongHome,
    scrollY,
    slide,
} from "./refresh.ts";
import { type Point, touches } from "./touch.ts";

const viewport = { width: 390, height: 844 };
test.use({ viewport, hasTouch: true, isMobile: true });

/** Below the top bar, on the first post of a feed. */
const middle = { x: viewport.width / 2, y: 200 };
/** A finger travel well past the threshold. */
const FAR = 300;

/** Pulls one finger `by` px down from `from`, once the page offers a refresh. */
const pull = async (page: Page, by: number, from: Point = middle): Promise<void> => {
    await expect(indicator(page)).toBeAttached();
    const { drag } = await touches(page);

    await drag([[from, { x: from.x, y: from.y + by }]], 8, 16);
};

/** The username of the page's own account. */
const usernameOf = async (page: Page): Promise<string> => {
    const me = await page.request.get("/api/v1/accounts/verify_credentials", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });

    return (await me.json()).username;
};

/** Another account mentions `username` with `text`. */
const mention = async (page: Page, username: string, text: string): Promise<void> => {
    const other = await page.context().browser()?.newPage();
    if (other === undefined) throw new Error("No browser");

    await logIn(other, newUsername("mira"));
    await post(other, await tokenOf(other), `@${username} ${text}`);
    await other.close();
};

// The live connection would bring what a refresh is meant to, so it gets no server.
test.beforeEach(async ({ page }) => {
    await page.routeWebSocket(/\/api\/v1\/streaming/, () => {});
    await logIn(page, newUsername("pull"));
});

test("pulling Home past the threshold shows a post it didn't have", async ({ page }) => {
    await openHome(page);
    const requests = counted(page, HOME);
    const text = `pulled ${crypto.randomUUID()}`;
    await post(page, await tokenOf(page), text);

    await expect(article(page, text)).toHaveCount(0);
    await pull(page, FAR);

    await expect(article(page, text)).toBeVisible();
    expect(requests()).toBe(1);
    await expectAtRest(page);
    await expect(indicator(page)).toBeHidden();
});

test("a short pull follows the finger, sends nothing and leaves no translate", async ({ page }) => {
    await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const requests = counted(page, HOME);
    const { send } = await touches(page);

    await send("touchStart", [middle]);
    await send("touchMove", [{ x: middle.x, y: middle.y + 60 }]);
    await expect.poll(() => slide(page)).toMatch(/^0px \d/);
    await expect(indicator(page)).toBeVisible();
    await send("touchEnd", []);

    await expectAtRest(page);
    await expect(indicator(page)).toBeHidden();
    expect(requests()).toBe(0);
});

test("pulling down away from the top scrolls and doesn't refresh", async ({ page }) => {
    await openLongHome(page);
    await expect(indicator(page)).toBeAttached();
    const requests = counted(page, HOME);
    await page.evaluate(() => globalThis.scrollTo({ top: 600, behavior: "instant" }));
    const before = await scrollY(page);

    await pull(page, 150, { x: middle.x, y: 300 });

    expect(before).toBeGreaterThan(200);
    await expect.poll(() => scrollY(page)).toBeLessThan(before);
    await expectAtRest(page);
    expect(requests()).toBe(0);
});

test("a sideways drag on a post doesn't pull", async ({ page }) => {
    const text = await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const box = await article(page, text).boundingBox();
    if (box === null) throw new Error("Not on screen");
    const start = { x: 300, y: box.y + box.height / 2 };
    const { send } = await touches(page);

    await send("touchStart", [start]);
    await send("touchMove", [{ x: start.x - 100, y: start.y + 40 }]);
    await send("touchMove", [{ x: start.x - 200, y: start.y + 150 }]);
    await page.waitForTimeout(100);
    const during = await slide(page);
    await send("touchEnd", []);

    expect(during).toBe("");
});

test("swiping up at the top scrolls the page", async ({ page }) => {
    await openLongHome(page);

    await pull(page, -200, { x: middle.x, y: 600 });

    await expect.poll(() => scrollY(page)).toBeGreaterThan(100);
    await expectAtRest(page);
});

test("a drag in a box that can scroll back up scrolls it, not the page", async ({ page }) => {
    const text = await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const box = article(page, text);
    await box.evaluate((element) => {
        element.style.cssText = "height: 120px; overflow-y: auto";
        element.append(Object.assign(document.createElement("div"), { style: "height: 600px" }));
        element.scrollTop = 100;
    });
    const bounds = await box.boundingBox();
    if (bounds === null) throw new Error("Not on screen");
    const start = { x: middle.x, y: bounds.y + 60 };
    const { send } = await touches(page);

    await send("touchStart", [start]);
    await send("touchMove", [{ x: start.x, y: start.y + FAR }]);
    await page.waitForTimeout(100);
    const during = await slide(page);
    await send("touchEnd", []);

    expect(during).toBe("");
});

test("a pull's last touch is cancelled, so it isn't also a tap", async ({ page }) => {
    await openHome(page);
    const cancelled = page.evaluate(() =>
        new Promise<boolean>((resolve) => {
            globalThis.addEventListener(
                "touchend",
                (event) => resolve(event.defaultPrevented),
                { once: true },
            );
        })
    );

    await pull(page, 60);

    expect(await cancelled).toBe(true);
    await expectAtRest(page);
    await expect(page).toHaveURL(/\/$/);
});

test("a pull taken back above the threshold sends nothing", async ({ page }) => {
    await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const requests = counted(page, HOME);
    const { send } = await touches(page);

    await send("touchStart", [middle]);
    await send("touchMove", [{ x: middle.x, y: middle.y + FAR }]);
    await expect(indicator(page)).toHaveClass(/pull-refresh--ready/);
    await send("touchMove", [{ x: middle.x, y: middle.y + 30 }]);
    await send("touchEnd", []);

    await expectAtRest(page);
    expect(requests()).toBe(0);
});

test("a second finger or a cancelled touch lets go without refreshing", async ({ page }) => {
    await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const requests = counted(page, HOME);
    const { send } = await touches(page);
    const far = { x: middle.x, y: middle.y + FAR };

    await send("touchStart", [middle]);
    await send("touchMove", [far]);
    await expect.poll(() => slide(page)).not.toBe("");
    await send("touchStart", [far, { x: 60, y: 300 }]);
    await expectAtRest(page);
    await send("touchEnd", []);

    await send("touchStart", [middle]);
    await send("touchMove", [far]);
    await expect.poll(() => slide(page)).not.toBe("");
    await send("touchCancel", []);

    await expectAtRest(page);
    expect(requests()).toBe(0);
});

test("a post removed from under the finger lets the page go", async ({ page }) => {
    const text = await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const box = await article(page, text).getByText(text).boundingBox();
    if (box === null) throw new Error("Not on screen");
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const { send } = await touches(page);

    await send("touchStart", [start]);
    await send("touchMove", [{ x: start.x, y: start.y + FAR }]);
    await expect.poll(() => slide(page)).not.toBe("");
    await article(page, text).getByText(text).evaluate((element) => element.remove());
    await send("touchEnd", []);

    await expectAtRest(page);
});

test("a pull can start on the top bar", async ({ page }) => {
    await openHome(page);
    const requests = counted(page, HOME);

    await pull(page, FAR, { x: middle.x, y: 25 });

    await expect.poll(requests).toBe(1);
    await expectAtRest(page);
});

test("scrolling waits for no touch listener away from the top", async ({ page }) => {
    await page.addInitScript(() => {
        const { addEventListener, removeEventListener } = document;
        const blocking = new Set<unknown>();
        Object.assign(globalThis, { blocking });
        document.addEventListener = (...args: Parameters<typeof addEventListener>) => {
            const [type, listener, options] = args;
            if (type === "touchmove" && typeof options === "object" && options.passive === false) {
                blocking.add(listener);
            }
            addEventListener.apply(document, args);
        };
        document.removeEventListener = (...args: Parameters<typeof removeEventListener>) => {
            if (args[0] === "touchmove") blocking.delete(args[1]);
            removeEventListener.apply(document, args);
        };
    });
    const blocking = () =>
        page.evaluate(() => (globalThis as unknown as { blocking: Set<unknown> }).blocking.size);
    await openLongHome(page);
    await expect(indicator(page)).toBeAttached();
    await expect.poll(blocking).toBe(1);

    await page.evaluate(() => globalThis.scrollTo({ top: 600, behavior: "instant" }));
    await expect.poll(blocking).toBe(0);

    await page.evaluate(() => globalThis.scrollTo({ top: 0, behavior: "instant" }));
    await expect.poll(blocking).toBe(1);
});

test.describe("when the refresh fails", () => {
    // The browser logs the aborted request itself.
    test.use({ ignoredConsoleErrors: [/ERR_FAILED/] });

    test("shows a toast, keeps the posts and slides back", async ({ page }) => {
        const text = await openHome(page);
        await page.route(`**${HOME}*`, (route) => route.abort());

        await pull(page, FAR);

        await expect(page.getByRole("alert")).toContainText("Couldn't refresh. Try again.");
        await expect(article(page, text)).toBeVisible();
        await expectAtRest(page);
    });

    test("a profile says so when only its account can't be looked up", async ({ page }) => {
        await page.goto(`/@${await usernameOf(page)}`);
        await expect(indicator(page)).toBeAttached();
        await page.route("**/api/v1/accounts/lookup*", (route) => route.abort());

        await pull(page, FAR);

        await expect(page.getByRole("alert")).toContainText("Couldn't refresh. Try again.");
        await expect(page.getByRole("region", { name: "Profile" })).toBeVisible();
        await expectAtRest(page);
    });
});

test("the page rests at the threshold while it refreshes, and a second pull starts nothing", async ({ page }) => {
    await openHome(page);
    const requests = counted(page, HOME);
    const release = await hold(page, `**${HOME}*`);

    await pull(page, FAR);
    await expect.poll(() => slide(page)).toBe(`0px ${HOLD}px`);
    await expect(indicator(page)).toBeVisible();

    const { send } = await touches(page);
    await send("touchStart", [middle]);
    await send("touchMove", [{ x: middle.x, y: middle.y + FAR }]);
    await page.waitForTimeout(100);
    expect(await slide(page)).toBe(`0px ${HOLD}px`);
    await send("touchEnd", []);
    release();

    await expectAtRest(page);
    expect(requests()).toBe(1);
});

test("pulling notifications and mentions shows what is new", async ({ page }) => {
    const username = newUsername("told");
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await logIn(page, username);

    for (const path of ["/notifications", "/notifications/mentions"]) {
        await page.goto(path);
        await expect(indicator(page)).toBeAttached();
        await expect(page.getByText("Loading notifications…")).toHaveCount(0);
        const text = `told ${crypto.randomUUID()}`;
        await mention(page, username, text);
        await expect(page.getByText(text)).toHaveCount(0);

        await pull(page, FAR);

        await expect(page.getByText(text)).toBeVisible();
        await expectAtRest(page);
    }
});

test("leaving a page while it refreshes leaves nothing of it pushed down", async ({ page }) => {
    await page.goto("/notifications");
    await expect(indicator(page)).toBeAttached();
    await expect(page.getByText("Loading notifications…")).toHaveCount(0);
    const release = await hold(page, "**/api/v2/notifications*");
    await pull(page, FAR);
    await expect.poll(() => slide(page)).toBe(`0px ${HOLD}px`);

    // The two pages share their sheet.
    await page.getByRole("link", { name: "Mentions" }).tap();

    await expectAtRest(page);
    release();
});

test("pulling a profile looks the account up again and shows its new posts", async ({ page }) => {
    const token = await tokenOf(page);
    await page.goto(`/@${await usernameOf(page)}`);
    await expect(page.getByRole("region", { name: "Profile" })).toBeVisible();
    await expect(indicator(page)).toBeAttached();
    const text = `profile ${crypto.randomUUID()}`;
    await post(page, token, text);
    const name = `Renamed ${crypto.randomUUID().slice(0, 8)}`;
    const renamed = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${token}` },
        data: { display_name: name },
    });
    expect(renamed.ok()).toBe(true);
    const release = await hold(page, "**/api/v1/accounts/*/statuses*");
    const lookup = page.waitForRequest("**/api/v1/accounts/lookup*");

    await pull(page, FAR);
    await lookup;

    // The account has changed under the refresh, which is still going.
    await expect(page.getByRole("banner").getByText(name)).toBeVisible();
    expect(await slide(page)).toBe(`0px ${HOLD}px`);
    release();
    await expect(article(page, text)).toBeVisible();
    await expectAtRest(page);
});

test("dragging over the avatar menu's sheet doesn't pull the page", async ({ page }) => {
    await openHome(page);
    await expect(indicator(page)).toBeAttached();
    await page.getByRole("banner").getByRole("button", { name: "Menu" }).tap();
    await expect(page.getByRole("menuitem").first()).toBeFocused();
    const { send } = await touches(page);

    await send("touchStart", [{ x: middle.x, y: 100 }]);
    await send("touchMove", [{ x: middle.x, y: 100 + FAR }]);
    await page.waitForTimeout(100);
    const during = await slide(page);
    await send("touchEnd", []);

    expect(during).toBe("");
});

test("a thread has no pull to refresh", async ({ page }) => {
    const text = await openHome(page);
    await expect(indicator(page)).toBeAttached();

    // The browser gives a tap close to an action icon or the avatar to that instead.
    await article(page, text).getByText(text).tap({ position: { x: 60, y: 2 } });

    await expect(page).not.toHaveURL(/\/$/);
    await expect(article(page, text)).toBeVisible();
    await expect(indicator(page)).toHaveCount(0);
});

test("with reduced motion it refreshes and ends with no inline styles", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openHome(page);
    const text = `still ${crypto.randomUUID()}`;
    await post(page, await tokenOf(page), text);

    await pull(page, FAR);

    await expect(article(page, text)).toBeVisible();
    await expectAtRest(page);
});
