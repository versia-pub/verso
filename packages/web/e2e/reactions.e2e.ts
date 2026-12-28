import type { Browser, Locator, Page } from "@playwright/test";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { toast } from "./post-menu-fixtures.ts";

/** Reacts to the status `id` with `emoji` as the account `page` is signed in as. */
const react = async (page: Page, id: string, emoji: string): Promise<void> => {
    const response = await page.request.post(`/api/v1/statuses/${id}/react/${emoji}`, {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    expect(response.ok()).toBe(true);
};

/** A post by someone else, which its author reacted to with each of `emojis`. */
const postByAnother = async (browser: Browser, ...emojis: string[]) => {
    const author = await browser.newPage();
    const username = newUsername("poster");
    await logIn(author, username);
    const text = newText("react");
    const { id } = await post(author, await tokenOf(author), text);
    for (const emoji of emojis) await react(author, id, emoji);
    await author.close();

    return { id, text, path: `/@${username}/${id}` };
};

/** The post with `text` and the parts its reactions are made with. */
const partsOf = (page: Page, text: string) => {
    const article = page.getByRole("article").filter({ hasText: text });
    const picker = page.getByRole("dialog", { name: "Add a reaction" });
    const reactions = article.getByRole("group", { name: "Reactions" });

    return {
        article,
        picker,
        reactions,
        pill: (name: string) => reactions.getByRole("button", { name, exact: true }),
        add: article.getByRole("button", { name: /^React to post by / }),
        search: picker.getByRole("searchbox", { name: "Search emoji" }),
    };
};

/**
 * Runs `before` ahead of each answer with the picker's code, which fails if it rejects. Call it
 * before the page loads, as an idle page loads the composer, which has the picker too.
 */
const holdPickerCode = (page: Page, before: () => Promise<void>): Promise<unknown> =>
    page.route("**/_web/immutable/chunks/*.js", async (route) => {
        const response = await route.fetch();
        const body = await response.text();
        try {
            if (body.includes("Search emoji")) await before();
            await route.fulfill({ response, body });
        } catch {
            await route.abort();
        }
    });

/** Searches the open `picker` for a thumbs up, and returns its cell. */
const findThumbsUp = async (picker: Locator): Promise<Locator> => {
    await picker.getByRole("searchbox", { name: "Search emoji" }).fill("thumbs up");
    const cell = picker.getByRole("gridcell").first();
    await expect(cell).toHaveAccessibleName(/thumbs up/i);

    return cell;
};

/** Answers the home timeline with `reaction` as the only one on the post `id`. */
const homeWithReaction = (page: Page, id: string, reaction: object): Promise<unknown> =>
    page.route((at) => at.pathname === "/api/v1/timelines/home", async (route) => {
        const response = await route.fetch();
        const statuses: { id: string }[] = await response.json();

        await route.fulfill({
            response,
            json: statuses.map((s) => s.id === id ? { ...s, reactions: [reaction] } : s),
        });
    });

test("an emoji picked with the mouse shows as the viewer's reaction and survives a reload", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    await page.goto(path);
    const { picker, pill, add, search } = partsOf(page, text);

    await add.click();
    await expect(add).toHaveAttribute("aria-expanded", "true");
    await expect(search).toBeFocused();
    const cell = await findThumbsUp(picker);
    const saved = page.waitForResponse("**/api/v1/statuses/*/react/*");
    await cell.click();

    await expect(picker).toBeHidden();
    await expect(add).toBeFocused();
    await expect(add).toHaveAttribute("aria-expanded", "false");
    await expect(pill("👍 1")).toHaveAttribute("aria-pressed", "true");

    await saved;
    await page.reload();

    await expect(pill("👍 1")).toHaveAttribute("aria-pressed", "true");
});

test("pressing someone else's reaction adds the viewer's, and pressing again takes it back", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser, "👍");
    await logIn(page, newUsername("reactor"));
    await page.goto(path);
    const { pill } = partsOf(page, text);
    await expect(pill("👍 1")).toHaveAttribute("aria-pressed", "false");

    await pill("👍 1").click();

    await expect(pill("👍 2")).toHaveAttribute("aria-pressed", "true");

    // A press while the first is being saved is ignored.
    await expect(async () => {
        await pill("👍 2").click({ timeout: 1000 });
        await expect(pill("👍 1")).toHaveAttribute("aria-pressed", "false", { timeout: 1000 });
    }).toPass();
});

test("taking back the only reaction by keyboard moves focus to the React button", async ({ page, browser }) => {
    const { id, path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    await react(page, id, "👍");
    await page.goto(path);
    const { reactions, pill, add } = partsOf(page, text);
    await pill("👍 1").focus();

    await page.keyboard.press("Enter");

    await expect(reactions).toBeHidden();
    await expect(add).toBeFocused();
});

test("a reaction added to a post on screen springs in, and one it loads with doesn't", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    // The intro is over too soon to catch, so it is noted as it starts.
    await page.addInitScript(() => {
        const sprung: string[] = [];
        Object.assign(globalThis, { sprung });
        const { animate } = Element.prototype;
        Object.assign(Element.prototype, {
            animate(this: Element, ...args: Parameters<Element["animate"]>): Animation {
                if (args[0] !== null && "translate" in args[0]) {
                    sprung.push((this.textContent ?? "").replaceAll(/\s/g, ""));
                }

                return animate.apply(this, args);
            },
        });
    });
    const sprung = () => page.evaluate(() => (globalThis as { sprung?: string[] }).sprung);
    await page.goto(path);
    const { picker, pill, add } = partsOf(page, text);

    await add.click();
    const cell = await findThumbsUp(picker);
    const saved = page.waitForResponse("**/api/v1/statuses/*/react/*");
    await cell.click();

    await expect(pill("👍 1")).toBeVisible();
    expect(await sprung()).toEqual(["👍1"]);

    await saved;
    await page.reload();

    await expect(pill("👍 1")).toBeVisible();
    expect(await sprung()).toEqual([]);
});

test("a keyboard alone can search, pick and close the picker", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    await page.goto(path);
    const { picker, pill, add, search } = partsOf(page, text);
    await add.focus();

    await page.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await page.keyboard.type("thumbs up");
    await expect(picker.getByRole("gridcell").first()).toHaveAccessibleName(/thumbs up/i);
    await page.keyboard.press("Enter");

    await expect(picker).toBeHidden();
    await expect(add).toBeFocused();
    await expect(pill("👍 1")).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(picker).toBeHidden();
    await expect(add).toBeFocused();
});

test("Escape away from the search field closes the picker and returns focus", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    await page.goto(path);
    const { picker, add, search } = partsOf(page, text);
    await add.click();
    await expect(search).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(search).not.toBeFocused();

    await page.keyboard.press("Escape");

    await expect(picker).toBeHidden();
    await expect(add).toBeFocused();
});

test("an emoji picked with Shift keeps the picker open", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    await page.goto(path);
    const { picker, pill, add, search } = partsOf(page, text);
    await add.click();
    const cell = await findThumbsUp(picker);

    await cell.click({ modifiers: ["Shift"] });

    await expect(pill("👍 1")).toBeVisible();
    await expect(picker).toBeVisible();
    await expect(search).toBeFocused();
});

test("an emoji picked for a reaction is first in the picker next time", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    await page.goto(path);
    const { picker, add, search } = partsOf(page, text);
    await add.click();
    const cell = await findThumbsUp(picker);
    await cell.click();
    await expect(picker).toBeHidden();

    await add.click();

    await expect(search).toHaveValue("");
    await expect(cell).toHaveAccessibleName(/thumbs up/i);
});

test("on a boost in a timeline, reactions go to the boosted post and presses don't open it", async ({ page, browser }) => {
    const { id, text } = await postByAnother(browser, "👍");
    await logIn(page, newUsername("reactor"));
    const boost = await page.request.post(`/api/v1/statuses/${id}/reblog`, {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    expect(boost.ok()).toBe(true);
    await page.goto("/");
    const { article, picker, pill, add, search } = partsOf(page, text);
    const saved = page.waitForResponse(`**/api/v1/statuses/${id}/react/*`);

    await pill("👍 1").click();

    await expect(pill("👍 2")).toHaveAttribute("aria-pressed", "true");
    expect((await saved).ok()).toBe(true);

    await add.click();
    await expect(search).toBeFocused();
    await article.getByText(text).click({ position: { x: 2, y: 2 } });

    await expect(picker).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
});

test.describe("when the picker's code doesn't load", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource|dynamically imported module/] });

    test("a toast says so, focus returns to the button and Retry opens the picker", async ({ page, browser }) => {
        const { path, text } = await postByAnother(browser);
        await logIn(page, newUsername("reactor"));
        let missing = true;
        await holdPickerCode(page, () => missing ? Promise.reject(new Error()) : Promise.resolve());
        await page.goto(path);
        const { picker, add, search } = partsOf(page, text);

        await add.click();

        await expect(page.locator(".toasts__item").filter({ visible: true }))
            .toContainText("Couldn't open the emoji picker");
        await expect(picker).toBeHidden();
        await expect(add).toBeFocused();

        missing = false;
        await page.locator(".toasts__item").getByRole("button", { name: "Retry" }).click();

        await expect(search).toBeFocused();
        await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("focus stays where the viewer moved it if they closed the picker first", async ({ page, browser }) => {
        const { path, text } = await postByAnother(browser);
        await logIn(page, newUsername("reactor"));
        const held = Promise.withResolvers<void>();
        await holdPickerCode(page, () => held.promise);
        await page.goto(path);
        const { article, picker, add } = partsOf(page, text);
        const like = article.getByRole("button", { name: /^Like post by / });
        await add.click();
        await expect(add).toHaveAttribute("aria-expanded", "true");
        await expect(picker.getByText("Loading emoji…")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(picker).toBeHidden();
        await like.focus();

        held.reject(new Error());

        await expect(page.locator(".toasts__item").filter({ visible: true }))
            .toContainText("Couldn't open the emoji picker");
        await expect(like).toBeFocused();
        await page.unrouteAll({ behavior: "ignoreErrors" });
    });
});

test("closing the picker before its code has loaded leaves it closed", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser);
    await logIn(page, newUsername("reactor"));
    const held = Promise.withResolvers<void>();
    await holdPickerCode(page, () => held.promise);
    await page.goto(path);
    const { article, picker, add, search } = partsOf(page, text);
    await add.click();
    await expect(add).toHaveAttribute("aria-expanded", "true");
    await expect(picker.getByText("Loading emoji…")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    held.resolve();

    // The search field is there once the code is, in the closed panel.
    await expect(article.locator(".emoji-panel input")).toHaveCount(1);
    await expect(search).toBeHidden();
    await expect(add).toBeFocused();
    await page.unrouteAll({ behavior: "ignoreErrors" });
});

test.describe("when the server refuses the emoji", () => {
    test.use({ ignoredConsoleErrors: [/status of 422/] });

    test("the reaction goes and a toast says why", async ({ page, browser }) => {
        const { path, text } = await postByAnother(browser);
        await logIn(page, newUsername("reactor"));
        await page.route(
            "**/api/v1/statuses/*/react/*",
            (route) => route.fulfill({ status: 422, json: { error: "Unknown emoji" } }),
        );
        await page.goto(path);
        const { picker, reactions, add } = partsOf(page, text);
        await add.click();
        const cell = await findThumbsUp(picker);

        await cell.click();

        await expect(toast(page, "This server can't use that emoji in reactions.")).toBeVisible();
        await expect(reactions).toBeHidden();
    });
});

test("another instance's emoji can't be pressed, and a click on it opens the post", async ({ page, baseURL }) => {
    const username = newUsername("reactor");
    await logIn(page, username);
    const text = newText("remote");
    const { id } = await post(page, await tokenOf(page), text);
    // Only global emoji can be reacted with, and no dev account can make one.
    const url = `${baseURL}/e2e-emoji.svg`;
    await page.route(url, (route) =>
        route.fulfill({
            contentType: "image/svg+xml",
            body:
                '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="16"><rect width="64" height="16"/></svg>',
        }));
    await homeWithReaction(page, id, {
        name: "blob@remote.test",
        count: 2,
        remote: true,
        me: false,
        url,
    });
    await page.goto("/");
    const { reactions } = partsOf(page, text);
    const chip = reactions.getByRole("img", { name: ":blob@remote.test: 2" });
    await expect(chip).toBeVisible();
    await expect(reactions.getByRole("button")).toHaveCount(0);

    await chip.click();

    await expect(page).toHaveURL(new RegExp(`/@${username}/${id}$`));
    await page.unrouteAll({ behavior: "ignoreErrors" });
});

test.describe("when an emoji's picture doesn't load", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("its name shows instead, beside a shortened count", async ({ page, baseURL }) => {
        await logIn(page, newUsername("reactor"));
        const text = newText("broken");
        const { id } = await post(page, await tokenOf(page), text);
        const url = `${baseURL}/e2e-missing.svg`;
        await page.route(url, (route) => route.fulfill({ status: 404 }));
        await homeWithReaction(page, id, {
            name: "blob@remote.test",
            count: 12_000,
            remote: true,
            me: false,
            url,
        });

        await page.goto("/");

        const chip = partsOf(page, text).reactions
            .getByRole("img", { name: ":blob@remote.test: 12000" });
        await expect(chip).toHaveText(/:blob:\s*12K/i);
        await page.unrouteAll({ behavior: "ignoreErrors" });
    });
});

test("a visitor sees the reactions and nothing to press", async ({ page, browser }) => {
    const { path, text } = await postByAnother(browser, "👍");

    await page.goto(path);
    const { reactions, add } = partsOf(page, text);

    await expect(reactions.getByRole("img", { name: "👍 1" })).toBeVisible();
    await expect(reactions.getByRole("button")).toHaveCount(0);
    await expect(add).toHaveCount(0);
});

test.describe("on a phone", () => {
    const viewport = { width: 390, height: 800 };
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("the picker is a bottom sheet, and picking closes it without opening the post", async ({ page }) => {
        await logIn(page, newUsername("reactor"));
        const text = newText("sheet");
        await post(page, await tokenOf(page), text);
        await page.goto("/");
        const { picker, pill, add, search } = partsOf(page, text);

        await add.tap();
        // The keyboard would cover the sheet, so the field doesn't take focus.
        await expect(picker).toBeFocused();
        await expect(search).toBeVisible();
        await expect.poll(async () => {
            const box = await picker.boundingBox();

            return box && [box.x, box.width, Math.round(box.y + box.height)];
        }).toEqual([0, viewport.width, viewport.height]);
        const cell = await findThumbsUp(picker);
        await cell.tap();

        await expect(picker).toBeHidden();
        await expect(pill("👍 1")).toHaveAttribute("aria-pressed", "true");
        await expect(page).toHaveURL(/\/$/);
    });
});
