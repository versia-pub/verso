import type { Locator, Page } from "@playwright/test";
import {
    accountMenu,
    expect,
    finishLogin,
    latestStatus,
    logIn,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";

const newText = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

/** Logs in as a new user on a desktop-sized window. */
const start = async (page: Page, prefix: string): Promise<string> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const username = newUsername(prefix);
    await logIn(page, username);

    return username;
};

/** Opens the composer from whichever "New post" button shows, and returns its dialog. */
const openComposer = async (page: Page, name = "New post"): Promise<Locator> => {
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name });
    await expect(composer).toBeVisible();

    return composer;
};

const idOf = async (locator: Locator): Promise<string> => {
    const id = await locator.getAttribute("id");
    expect(id).not.toBeNull();

    return id ?? "";
};

/** Waits for fades to end, so a measured box is the final one. */
const settled = async (page: Page): Promise<void> => {
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
};

const box = async (locator: Locator) => {
    await settled(locator.page());
    const rect = await locator.boundingBox();
    expect(rect).not.toBeNull();

    return rect ?? { x: 0, y: 0, width: 0, height: 0 };
};

/** The viewport box of the editor's selection. */
const selectionBox = (page: Page) =>
    page.evaluate(() => {
        const { top, bottom, left } = getSelection()?.getRangeAt(0).getBoundingClientRect() ??
            new DOMRect();

        return { top, bottom, left };
    });

const homePosts = (page: Page): Locator => page.getByRole("article");

const textLeft = (editor: Locator): Promise<number> =>
    editor.evaluate((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);

        return range.getBoundingClientRect().left;
    });

/** How far the first toolbar icon starts from where the post's text does. */
const iconOffText = async (composer: Locator): Promise<number> => {
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    await editor.fill("edge");
    const icon = await box(composer.getByRole("button", { name: "Add media" }).locator("svg"));

    return icon.x - await textLeft(editor);
};

/** Presses Post and waits for the server's answer, which the composer closes without. */
const submit = async (page: Page, composer: Locator): Promise<void> => {
    const answered = page.waitForResponse((response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/v1/statuses"
    );
    await composer.getByRole("button", { name: "Post", exact: true }).click();
    await answered;
};

const get = async (page: Page, token: string, path: string) => {
    const response = await page.request.get(path, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.ok()).toBe(true);

    return await response.json();
};

test("posts a new status to the top of Home", async ({ page }) => {
    await start(page, "new");
    const composer = await openComposer(page);
    const text = newText("hello");

    await composer.getByRole("textbox", { name: "Write a post" }).fill(text);
    await composer.getByRole("button", { name: "Post", exact: true }).click();

    await expect(composer).toBeHidden();
    await expect(homePosts(page).filter({ hasText: text })).toBeVisible();
});

test("replies to another user's status with their mention filled in", async ({ page }) => {
    const author = await start(page, "author");
    const text = newText("original");
    const created = await post(page, await tokenOf(page), text);

    await accountMenu(page, author).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    const replier = newUsername("replier");
    await finishLogin(page, replier);
    const token = await tokenOf(page);
    const follow = await page.request.post(`/api/v1/accounts/${created.account.id}/follow`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(follow.ok()).toBe(true);
    await page.goto("/");
    const original = homePosts(page).filter({ hasText: text });

    await original.getByRole("button", { name: /^Reply to/ }).click();
    const composer = page.getByRole("dialog", { name: "Reply" });
    await expect(composer).toBeVisible();
    await expect(composer.getByText(text)).toBeVisible();
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    await expect(editor).toContainText(`@${created.account.acct}`);
    await expect(page.getByRole("listbox", { name: "Suggestions" })).toBeHidden();
    const reply = newText("answer");

    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(` ${reply}`);
    await submit(page, composer);

    await expect(composer).toBeHidden();
    const context = await get(page, token, `/api/v1/statuses/${created.id}/context`);
    expect(context.descendants).toHaveLength(1);
    expect(context.descendants[0].in_reply_to_id).toBe(created.id);
    expect(context.descendants[0].content).toContain(reply);
    expect(context.descendants[0].content).toContain(created.account.acct.split("@")[0]);
});

test("the visibility menu moves focus by arrow keys, picks and returns focus to its button", async ({ page }) => {
    await start(page, "visibility");
    const composer = await openComposer(page);
    const menu = page.getByRole("menu", { name: "Visibility" });
    await composer.getByRole("textbox", { name: "Write a post" }).fill("hello");

    await composer.getByRole("button", { name: "Visibility: Public" }).click();

    await expect(composer.getByRole("button", { name: "Visibility: Public" })).toHaveAttribute(
        "aria-expanded",
        "true",
    );
    await expect(menu.getByRole("menuitemradio", { name: /^Public/ })).toBeFocused();
    await expect(menu.getByRole("menuitemradio", { name: /^Public/ })).toBeChecked();

    await page.keyboard.press("ArrowUp");
    await expect(menu.getByRole("menuitemradio", { name: /^Mentioned people only/ })).toBeFocused();

    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    const unlisted = composer.getByRole("button", { name: "Visibility: Unlisted" });
    await expect(unlisted).toBeFocused();

    await unlisted.click();
    await expect(menu.getByRole("menuitemradio", { name: /^Unlisted/ })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(composer).toBeVisible();
    await expect(unlisted).toBeFocused();

    await unlisted.click();
    await expect(menu.getByRole("menuitemradio", { name: /^Unlisted/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(menu).toBeHidden();
    await expect(composer.getByRole("button", { name: "Post", exact: true })).toBeFocused();
});

test("the footer and header menus stay on a narrow phone's screen", async ({ page }) => {
    const first = await start(page, "narrow-first");
    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, newUsername("narrow-second"));
    await page.setViewportSize({ width: 320, height: 700 });
    const composer = await openComposer(page);

    await composer.getByRole("button", { name: "Visibility: Public" }).click();
    await expect(page.getByRole("menu", { name: "Visibility" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");

    await composer.getByRole("button", { name: /change account$/ }).click();
    await expect(page.getByRole("menu", { name: "Post as" })).toBeInViewport({ ratio: 1 });
});

test("the account picker focuses the current account and switches by keyboard", async ({ page }) => {
    const first = await start(page, "picker-first");
    const second = newUsername("picker-second");
    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);
    const composer = await openComposer(page);
    const button = composer.getByRole("button", { name: `Posting as @${second}, change account` });
    const menu = page.getByRole("menu", { name: "Post as" });

    await button.click();

    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("menuitemradio", { name: `@${second}` })).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitemradio", { name: `@${first}` })).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(menu).toBeHidden();
    const switched = composer.getByRole("button", {
        name: `Posting as @${first}, change account`,
    });
    await expect(switched).toBeFocused();

    await switched.click();
    const current = menu.getByRole("menuitemradio", { name: `@${first}` });
    await expect(current).toBeFocused();
    await expect(current).toBeChecked();
});

test("the first toolbar icon starts on the text's edge and the X ends on Post's", async ({ page }) => {
    await start(page, "edges");
    const composer = await openComposer(page);

    expect(Math.abs(await iconOffText(composer))).toBeLessThanOrEqual(0.5);

    const x = await box(composer.getByRole("button", { name: "Close" }).locator("svg"));
    const send = await box(composer.getByRole("button", { name: "Post", exact: true }));
    expect(Math.abs(x.x + x.width - (send.x + send.width))).toBeLessThanOrEqual(0.5);
});

test("keeps the draft when the composer is closed", async ({ page }) => {
    await start(page, "draft");
    let composer = await openComposer(page);
    const text = newText("unfinished");
    await composer.getByRole("textbox", { name: "Write a post" }).fill(text);

    await composer.getByRole("button", { name: "Close" }).click();

    await expect(composer).toBeHidden();
    composer = await openComposer(page);
    await expect(composer.getByRole("textbox", { name: "Write a post" })).toHaveText(text);
});

test("a press that starts in the composer and ends on the backdrop keeps it open, and one on the backdrop closes it", async ({ page }) => {
    await start(page, "backdrop");
    const composer = await openComposer(page);
    const inside = await box(composer.getByRole("textbox", { name: "Write a post" }));

    await page.mouse.move(inside.x + 10, inside.y + 10);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();

    await expect(composer).toHaveJSProperty("open", true);

    // A key press clicks its button, even with the pointer down on the backdrop.
    await page.mouse.down();
    await composer.getByRole("button", { name: /^Visibility/ }).press("Enter");

    await expect(composer).toHaveJSProperty("open", true);

    await page.mouse.up();

    await expect(composer).toBeHidden();
});

test("going to the drafts list and back keeps the composer open and focuses the Drafts button", async ({ page }) => {
    await start(page, "drafts");
    const original = newText("original");
    await post(page, await tokenOf(page), original);
    await page.reload();
    let composer = await openComposer(page);
    await composer.getByRole("textbox", { name: "Write a post" }).fill(newText("unfinished"));
    await composer.getByRole("button", { name: "Close" }).click();
    await expect(composer).toBeHidden();
    await homePosts(page).filter({ hasText: original }).getByRole("button", { name: /^Reply to/ })
        .click();
    composer = page.getByRole("dialog", { name: "Reply" });
    await expect(composer.getByRole("textbox", { name: "Write a post" })).toBeFocused();

    await composer.getByRole("button", { name: "Drafts, 1" }).click();
    await composer.getByRole("button", { name: "Back" }).click();

    await expect(composer).toHaveJSProperty("open", true);
    await expect(composer.getByRole("button", { name: "Drafts, 1" })).toBeFocused();
    await expect(composer.getByRole("textbox", { name: "Write a post" })).toBeVisible();

    await composer.getByRole("button", { name: "Drafts, 1" }).click();
    await composer.getByRole("button", { name: /^Delete draft:/ }).click();

    await expect(composer.getByRole("button", { name: "Back" })).toBeFocused();
});

test("opens the composer over Home from /compose", async ({ page }) => {
    await start(page, "deeplink");

    await page.goto("/compose");

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("dialog", { name: "New post" })).toBeVisible();
});

test("switches between the rich editor and Markdown, and posts bold text", async ({ page }) => {
    await start(page, "markdown");
    const token = await tokenOf(page);
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    const word = newText("bold").replace(" ", "");

    await editor.click();
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type(word);
    await page.keyboard.press("ControlOrMeta+b");
    await composer.getByRole("button", { name: "More options" }).click();
    await page.getByRole("checkbox", { name: "Write in Markdown" }).check();

    await expect(editor).toHaveValue(`**${word}**`);

    await editor.fill(`**${word}** and more`);
    await page.getByRole("checkbox", { name: "Write in Markdown" }).uncheck();

    await expect(editor.locator("strong")).toHaveText(word);
    await expect(editor).toContainText("and more");

    await composer.getByRole("button", { name: "More options" }).click();
    await expect(page.getByRole("checkbox", { name: "Write in Markdown" })).toBeHidden();
    await expect(composer).toBeVisible();
    await composer.getByRole("button", { name: "Post", exact: true }).click();

    await expect(composer).toBeHidden();
    await expect(homePosts(page).filter({ hasText: word }).locator("strong")).toHaveText(word);
    const status = await latestStatus(page, token);
    expect(status.content).toContain(`<strong>${word}</strong>`);
});

test("the text style button hides in Markdown mode and shows again in the rich editor", async ({ page }) => {
    await start(page, "stylemd");
    const composer = await openComposer(page);
    const button = composer.getByRole("button", { name: "Text style" });
    await expect(button).toBeVisible();

    await composer.getByRole("button", { name: "More options" }).click();
    await page.getByRole("checkbox", { name: "Write in Markdown" }).check();

    await expect(button).toBeHidden();

    await page.getByRole("checkbox", { name: "Write in Markdown" }).uncheck();

    await expect(button).toBeVisible();
});

test("typing a slash in the editor lists the Poll and Media commands", async ({ page }) => {
    await start(page, "slash");
    const composer = await openComposer(page);
    await composer.getByRole("textbox", { name: "Write a post" }).click();

    await page.keyboard.type("/");

    const commands = page.getByRole("listbox", { name: "Commands" });
    await expect(commands.getByRole("option", { name: "Poll" })).toBeVisible();
    await expect(commands.getByRole("option", { name: "Media" })).toBeVisible();
});

test("posts in the language picked from the list", async ({ page }) => {
    await start(page, "language");
    const token = await tokenOf(page);
    const composer = await openComposer(page);
    const text = newText("language");

    await composer.getByRole("textbox", { name: "Write a post" }).fill(text);
    await composer.getByRole("button", { name: "More options" }).click();
    await page.getByRole("combobox", { name: "Language" }).selectOption({ label: "German" });
    await page.keyboard.press("Escape");
    await submit(page, composer);

    await expect(composer).toBeHidden();
    expect((await latestStatus(page, token)).language).toBe("de");
});

test("inserts an emoji from the picker at the cursor", async ({ page }) => {
    await start(page, "emoji");
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    await editor.fill("ab");
    await page.keyboard.press("ArrowLeft");

    await composer.getByRole("button", { name: "Emoji" }).click();
    const picker = page.getByRole("dialog", { name: "Emoji" });
    const search = picker.getByRole("searchbox", { name: "Search emoji" });
    // It gets focus once the picker has opened and cleared the last search.
    await expect(search).toBeFocused();
    await search.fill("thumbs up");
    const cell = picker.getByRole("gridcell").first();
    await expect(cell).toHaveAccessibleName(/thumbs up/i);
    await cell.click();

    await expect(editor).toHaveText("a👍b");
});

test("the text style menu focuses its first item, returns focus to the editor and makes a heading", async ({ page }) => {
    await start(page, "style");
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    const menu = page.getByRole("menu", { name: "Text style" });
    const button = composer.getByRole("button", { name: "Text style" });
    await editor.click();

    await button.click();

    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveText([
        "Heading",
        "Bulleted list",
        "Numbered list",
        "Quote",
        "Code block",
    ]);
    await expect(menu.getByRole("menuitem").first()).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem").nth(1)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(composer).toBeVisible();
    await expect(editor).toBeFocused();

    await button.click();
    await menu.getByRole("menuitem", { name: "Heading" }).click();
    await page.keyboard.type("Title");

    await expect(editor.getByRole("heading", { name: "Title" })).toBeVisible();
});

test("the text style menu opened from the keyboard returns focus to its button and acts at the cursor", async ({ page }) => {
    await start(page, "styleboard");
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    const menu = page.getByRole("menu", { name: "Text style" });
    const button = composer.getByRole("button", { name: "Text style" });
    await editor.fill("Title");

    await button.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(editor.getByRole("heading", { name: "Title" })).toBeVisible();
    await expect(editor).toBeFocused();
});

test("the skin tone menu closes alone and keeps the emoji picker open", async ({ page }) => {
    await start(page, "tone");
    const composer = await openComposer(page);
    await composer.getByRole("button", { name: "Emoji" }).click();
    const picker = page.getByRole("dialog", { name: "Emoji" });
    const menu = page.getByRole("menu", { name: "Skin tone" });
    const button = picker.getByRole("button", { name: /^Skin tone: / });
    await expect(picker.getByRole("searchbox", { name: "Search emoji" })).toBeFocused();

    await button.click();

    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitemradio", { checked: true })).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(menu.getByRole("menuitemradio").nth(1)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await expect(picker).toBeVisible();

    await button.click();
    await menu.getByRole("menuitemradio", { name: "Dark", exact: true }).click();

    await expect(menu).toBeHidden();
    await expect(picker).toBeVisible();
    await expect(picker.getByRole("button", { name: "Skin tone: Dark" })).toBeVisible();
});

test("posts a poll", async ({ page }) => {
    await start(page, "poll");
    const token = await tokenOf(page);
    const composer = await openComposer(page);
    const question = newText("which");

    await composer.getByRole("textbox", { name: "Write a post" }).fill(question);
    await composer.getByRole("button", { name: "Poll" }).click();
    await composer.getByRole("textbox", { name: "Option 1" }).fill("Red");
    await composer.getByRole("textbox", { name: "Option 2" }).fill("Blue");
    await composer.getByLabel("Ends in").selectOption({ label: "3 days" });
    const request = page.waitForRequest((sent) =>
        sent.method() === "POST" && new URL(sent.url()).pathname === "/api/v1/statuses"
    );
    await composer.getByRole("button", { name: "Post", exact: true }).click();

    expect((await request).postDataJSON().poll.expires_in).toBe(259200);
    await expect(composer).toBeHidden();
    const status = homePosts(page).filter({ hasText: question });
    await expect(status).toContainText(question);
    await expect(status).toContainText("Red");
    await expect(status).toContainText("Blue");
    const created = await latestStatus(page, token);
    expect(created.poll?.options.map((o) => o.title)).toEqual(["Red", "Blue"]);
});

test("the editor names the open suggestion and command lists, and takes their picks", async ({ browser, page }) => {
    const other = newUsername("friend");
    const context = await browser.newContext();
    await logIn(await context.newPage(), other);
    await context.close();
    await start(page, "suggest");
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });

    await editor.click();
    await page.keyboard.type(`@${other.slice(0, 10)}`);
    const suggestions = page.getByRole("listbox", { name: "Suggestions" });
    await expect(suggestions).toBeVisible();
    await expect(editor).toHaveAttribute("aria-controls", await idOf(suggestions));
    await page.keyboard.press("Enter");

    await expect(editor).toContainText(`@${other}`);
    await expect(suggestions).toBeHidden();

    await page.keyboard.press("Enter");
    await page.keyboard.type("/poll");
    const commands = page.getByRole("listbox", { name: "Commands" });
    await expect(commands).toBeVisible();
    await expect(editor).toHaveAttribute("aria-controls", await idOf(commands));
    await page.keyboard.press("Enter");

    await expect(composer.getByRole("group", { name: "Poll" })).toBeVisible();
});

test("the format bubble keeps its place when it grows and when the editor moves or resizes", async ({ page }) => {
    await start(page, "grow");
    await page.setViewportSize({ width: 1280, height: 900 });
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });

    await editor.click();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Enter");
    await page.keyboard.type("selected");
    await page.keyboard.press("Shift+Home");
    const bubble = page.locator(".format-bubble");
    await expect(bubble).toBeVisible();

    const offset = async () => {
        const text = await box(editor.locator("p").last());
        const rect = await box(bubble);

        return { left: rect.x - text.x, gap: text.y - (rect.y + rect.height) };
    };
    const placed = await offset();
    const keepsPlace = () =>
        expect.poll(async () => {
            const { left, gap } = await offset();

            return Math.max(Math.abs(left - placed.left), Math.abs(gap - placed.gap));
        }).toBeLessThan(1);

    // The dialog is as wide as before, so only its place changes.
    await page.setViewportSize({ width: 1000, height: 900 });
    await keepsPlace();

    await page.addStyleTag({ content: ".ProseMirror > p:first-child { min-height: 300px }" });
    await keepsPlace();

    await bubble.getByRole("button", { name: "Link" }).click();
    await expect(bubble.getByRole("textbox", { name: "Link address" })).toBeFocused();
    await keepsPlace();
});

test("the command list and format bubble follow the text they belong to", async ({ page }) => {
    await start(page, "float");
    const composer = await openComposer(page);
    const editor = composer.getByRole("textbox", { name: "Write a post" });

    await editor.click();
    await page.keyboard.type("/");
    const commands = page.getByRole("listbox", { name: "Commands" });
    await expect(commands).toBeVisible();
    const line = await box(editor.locator("p").first());
    const list = await box(commands);
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };

    // The list hangs from the caret's box, which sits inside the line's half-leading.
    expect(Math.abs(list.y - (line.y + line.height + 8))).toBeLessThan(4);
    expect(list.x).toBeGreaterThanOrEqual(8);
    expect(list.x + list.width).toBeLessThanOrEqual(viewport.width - 8);
    expect(list.y + list.height).toBeLessThanOrEqual(viewport.height);

    await page.keyboard.press("Backspace");
    await expect(commands).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 500 });
    for (let i = 0; i < 2; i++) await page.keyboard.press("Enter");
    await page.keyboard.type("\u{1F600} first");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("second \u{1F600}");
    for (let i = 0; i < 20; i++) await page.keyboard.press("Enter");
    await page.keyboard.press("Control+Home");
    for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+End");
    const bubble = page.getByRole("toolbar", { name: "Format selection" });
    await expect(bubble).toBeVisible();

    const above = async (): Promise<number> => {
        const rect = await box(bubble);

        return (await selectionBox(page)).top - (rect.y + rect.height);
    };
    const gap = await above();
    const before = await selectionBox(page);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(16);

    await composer.locator(".composer-body").evaluate((node) => node.scrollBy(0, 30));
    await expect.poll(async () => (await selectionBox(page)).top).toBeLessThan(before.top);
    await expect.poll(async () => Math.abs((await above()) - gap)).toBeLessThan(1);

    await page.setViewportSize({ width: 360, height: 500 });
    await expect.poll(async () => {
        const { x, width } = await box(bubble);

        return x + width;
    }).toBeLessThanOrEqual(360 - 8);
    expect((await box(bubble)).x).toBeGreaterThanOrEqual(8);

    // Scrolled out of view, the selection takes its bubble with it.
    const popover = page.locator(".format-bubble");
    const body = composer.locator(".composer-body");
    await body.evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await expect(popover).toHaveCSS("opacity", "0");
    await expect(popover).toHaveJSProperty("inert", true);
    await body.evaluate((node) => node.scrollTo(0, 0));
    await expect(popover).toHaveCSS("opacity", "1");
    await expect(popover).toHaveJSProperty("inert", false);

    // A selection taller than the window still has its bubble inside it.
    await page.keyboard.press("ControlOrMeta+a");
    await expect.poll(async () => {
        const { y, height } = await box(popover);

        return y >= 8 && y + height <= 500 - 8;
    }).toBe(true);

    await page.keyboard.press("ArrowRight");
    await expect(bubble).toBeHidden();
});

test("the format bubble stays clear of a notch", async ({ page, context }) => {
    await start(page, "notch");
    await page.setViewportSize({ width: 393, height: 852 });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34 } });
    const composer = await openComposer(page);
    await composer.getByRole("textbox", { name: "Write a post" }).click();
    await page.keyboard.type("selected");
    await page.keyboard.press("Shift+Home");
    const bubble = page.locator(".format-bubble");
    await expect(bubble).toBeVisible();

    await bubble.getByRole("button", { name: "Link" }).click();
    await expect(bubble.getByRole("textbox", { name: "Link address" })).toBeFocused();

    expect((await box(bubble)).y).toBeGreaterThanOrEqual(59 + 8);
});

test("posts with a content warning", async ({ page }) => {
    await start(page, "warning");
    const composer = await openComposer(page);
    const warning = newText("spoilers");

    const secret = newText("secret");

    await composer.getByRole("textbox", { name: "Write a post" }).fill(secret);
    await composer.getByRole("button", { name: "Content warning" }).click();
    await composer.getByRole("textbox", { name: "Content warning" }).fill(warning);
    await composer.getByRole("button", { name: "Post", exact: true }).click();

    await expect(composer).toBeHidden();
    const status = homePosts(page).filter({ hasText: warning });
    await expect(status).toBeVisible();
    await expect(status.getByText(secret)).toBeHidden();

    await status.getByRole("button", { name: "Show post" }).click();

    await expect(status.getByText(secret)).toBeVisible();
});

test("keeps the height the body is resized to after a reload, with the editor filling it", async ({ page }) => {
    await start(page, "resize");
    let composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    const before = Math.round((await composer.boundingBox())?.height ?? 0);

    await body.evaluate((element) => void (element.style.height = "420px"));

    await expect.poll(async () => Math.round((await composer.boundingBox())?.height ?? 0))
        .toBeGreaterThan(
            before,
        );
    const bottomGap = async (): Promise<number> => {
        const [bodyBox, editorBox] = [await body.boundingBox(), await editor.boundingBox()];

        return Math.round(
            (bodyBox?.y ?? 0) + (bodyBox?.height ?? 0) - (editorBox?.y ?? 0) -
                (editorBox?.height ?? 0),
        );
    };
    // The body's padding and nothing else is left under the editor.
    expect(await bottomGap()).toBeLessThanOrEqual(16);

    await page.reload();
    composer = await openComposer(page);

    await expect.poll(async () =>
        Math.round((await composer.locator(".composer-body").boundingBox())?.height ?? 0)
    )
        .toBe(420);
});

test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("fills the screen", async ({ page }) => {
        await logIn(page, newUsername("phone"));
        const composer = await openComposer(page);

        await expect.poll(async () => {
            const box = await composer.boundingBox();

            return box === null ? null : [box.x, box.y, box.width, box.height].map(Math.round);
        }).toEqual([0, 0, 390, 800]);
        await expect(composer.locator(".composer-body")).toHaveCSS("resize", "none");
    });

    test("posts", async ({ page }) => {
        await logIn(page, newUsername("phone"));
        const composer = await openComposer(page);
        const text = newText("small");

        await composer.getByRole("textbox", { name: "Write a post" }).fill(text);
        await composer.getByRole("button", { name: "Post", exact: true }).click();

        await expect(composer).toBeHidden();
        await expect(homePosts(page).filter({ hasText: text })).toBeVisible();
    });

    test("the first toolbar icon starts on the text's edge", async ({ page }) => {
        await logIn(page, newUsername("phone"));
        const composer = await openComposer(page);

        expect(Math.abs(await iconOffText(composer))).toBeLessThanOrEqual(0.5);
    });

    // With two accounts the picker is only an avatar, which fits centred beside a drafts button.
    test("centres the account in the header with and without a drafts button", async ({ page }) => {
        await logIn(page, newUsername("centre"));
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await page.getByRole("menuitem", { name: "Add account" }).click();
        await finishLogin(page, newUsername("centre-other"));
        const original = newText("original");
        await post(page, await tokenOf(page), original);
        await page.reload();
        const offCentre = async (composer: Locator): Promise<number> => {
            const account = await box(composer.getByRole("button", { name: /change account$/ }));
            const dialog = await box(composer);

            return account.x + account.width / 2 - (dialog.x + dialog.width / 2);
        };

        let composer = await openComposer(page);

        expect(Math.abs(await offCentre(composer))).toBeLessThanOrEqual(0.5);

        await composer.getByRole("textbox", { name: "Write a post" }).fill(newText("unfinished"));
        await composer.getByRole("button", { name: "Cancel" }).click();
        await expect(composer).toBeHidden();
        await homePosts(page).filter({ hasText: original })
            .getByRole("button", { name: /^Reply to/ }).click();
        composer = page.getByRole("dialog", { name: "Reply" });

        await expect(composer.getByRole("button", { name: "Drafts, 1" })).toBeVisible();
        expect(Math.abs(await offCentre(composer))).toBeLessThanOrEqual(0.5);
    });
});

test.describe("just above the narrow breakpoint", () => {
    test.use({ viewport: { width: 420, height: 800 } });

    test("the toolbar shows the text style button", async ({ page }) => {
        await logIn(page, newUsername("above"));
        const composer = await openComposer(page);

        await expect(composer.getByRole("button", { name: "Text style" })).toBeVisible();
    });
});

test.describe("just below the narrow breakpoint", () => {
    test.use({ viewport: { width: 410, height: 800 } });

    test("the toolbar hides the text style button and the More menu has the group", async ({ page }) => {
        await logIn(page, newUsername("below"));
        const composer = await openComposer(page);

        await expect(composer.getByRole("button", { name: "Text style" })).toBeHidden();

        await composer.getByRole("button", { name: "More options" }).click();

        await expect(page.getByRole("group", { name: "Text style" })).toBeVisible();
    });
});

test.describe("on the narrowest phone", () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test("keeps the footer inside the dialog and offers the text styles in the More menu", async ({ page }) => {
        await logIn(page, newUsername("clip"));
        const composer = await openComposer(page);
        const editor = composer.getByRole("textbox", { name: "Write a post" });
        await editor.fill("Title");

        await expect(composer.getByRole("button", { name: "Text style" })).toBeHidden();
        const footer = composer.locator(".composer-dialog__footer");
        const fits = await footer.evaluate((node) => node.scrollWidth <= node.clientWidth);
        expect(fits).toBe(true);

        await composer.getByRole("button", { name: "More options" }).click();
        await page.getByRole("group", { name: "Text style" }).getByRole("button", {
            name: "Heading",
        }).click();

        await expect(page.getByRole("dialog", { name: "More options" })).toBeHidden();
        await expect(editor.getByRole("heading", { name: "Title" })).toBeVisible();
        await expect(editor).toBeFocused();
    });

    test("keeps the account, Post and the footer apart and inside at 200% text", async ({ page }) => {
        await logIn(page, newUsername("large"));
        const composer = await openComposer(page);
        await page.addStyleTag({ content: ":root { font-size: 200%; }" });

        const dialog = await box(composer);
        const account = await box(composer.locator(".composer-header__picker > *"));
        const cancel = await box(composer.getByRole("button", { name: "Cancel" }));
        const send = await box(composer.getByRole("button", { name: "Post", exact: true }));
        const visibility = await box(composer.locator(".visibility-menu__button"));

        expect(account.x).toBeGreaterThanOrEqual(cancel.x + cancel.width);
        expect(send.y).toBeGreaterThanOrEqual(account.y + account.height);
        for (const { x, width } of [account, send, visibility]) {
            expect(x + width).toBeLessThanOrEqual(dialog.x + dialog.width);
        }
    });

    test("inserts an emoji picked from the More menu", async ({ page }) => {
        await logIn(page, newUsername("narrow"));
        const composer = await openComposer(page);
        const editor = composer.getByRole("textbox", { name: "Write a post" });
        await editor.fill("ab");
        await page.keyboard.press("ArrowLeft");

        await composer.getByRole("button", { name: "More options" }).click();
        await page.getByRole("button", { name: "Emoji" }).click();
        const picker = page.getByRole("dialog", { name: "Emoji" });

        await expect(picker).toBeVisible();
        // The sheet slides in, so it is measured once it has settled.
        await expect.poll(async () => {
            const box = await picker.boundingBox();

            return box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 &&
                box.y + box.height <= 640;
        }).toBe(true);

        await picker.getByRole("searchbox", { name: "Search emoji" }).fill("thumbs up");
        const cell = picker.getByRole("gridcell").first();
        await expect(cell).toHaveAccessibleName(/thumbs up/i);
        await cell.click();

        await expect(editor).toHaveText("a👍b");
    });
});
