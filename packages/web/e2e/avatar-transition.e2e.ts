import type { Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { author, followAs, member } from "./profile-fixtures.ts";

type Recorded = {
    /** What each element named `avatar` is when the transition starts, like `data-avatar:alice`. */
    named: string[];
    /** The same once the page has updated. */
    after: string[];
    /** The pseudo-elements of the avatar animated when the transition was ready. */
    groups: string[];
    finished: boolean;
};

/** Records each `document.startViewTransition` from now on, in `window.transitions`. */
const record = async (page: Page): Promise<void> => {
    await page.addInitScript(() => {
        const original = document.startViewTransition?.bind(document);
        const recorded: Recorded[] = [];
        Object.assign(window, { transitions: recorded });
        if (original === undefined) return;

        const namedAvatars = (): string[] =>
            [...document.querySelectorAll("[style*='view-transition-name: avatar']")].map((
                element,
            ) => ["data-avatar", "data-avatar-header"].flatMap((attribute) =>
                element.hasAttribute(attribute)
                    ? [`${attribute}:${element.getAttribute(attribute)}`]
                    : []
            ).join());

        document.startViewTransition = (callback) => {
            const entry: Recorded = {
                named: namedAvatars(),
                after: [],
                groups: [],
                finished: false,
            };
            recorded.push(entry);

            const update = typeof callback === "function"
                ? async () => {
                    await callback();
                    entry.after = namedAvatars();
                }
                : callback;
            const transition = original(update);
            transition.ready.then(() => {
                entry.groups = document.getAnimations().flatMap((animation) => {
                    const { pseudoElement } = animation.effect as KeyframeEffect;

                    return pseudoElement?.includes("(avatar)") ? [pseudoElement] : [];
                });
            }, () => {});
            transition.finished.then(() => (entry.finished = true), () => (entry.finished = true));

            return transition;
        };
    });
};

const transitions = (page: Page): Promise<Recorded[]> =>
    page.evaluate(() => (globalThis as unknown as { transitions: Recorded[] }).transitions);

/** Waits for every transition started so far to end and its names to be gone. */
const settled = async (page: Page): Promise<void> => {
    await expect.poll(async () => (await transitions(page)).every(({ finished }) => finished))
        .toBe(true);
    await expect(page.locator("[style*='view-transition-name']")).toHaveCount(0);
};

/** Signs in on a desktop-sized window and posts once. */
const posted = async (page: Page): Promise<{ username: string; text: string }> => {
    const username = newUsername("avatar");
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, username);
    const text = `avatar ${crypto.randomUUID().slice(0, 8)}`;
    await post(page, await tokenOf(page), text);

    return { username, text };
};

const travelled = [
    "::view-transition-group(avatar)",
    "::view-transition-old(avatar)",
    "::view-transition-new(avatar)",
];

test("opening your profile from the nav moves no avatar", async ({ page }) => {
    await record(page);
    const { username, text } = await posted(page);
    const profile = new RegExp(`/@${username}$`);
    await page.goto("/");
    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();

    await page.locator(".account-menu__button").click();
    await page.getByRole("menuitem", { name: "Your profile" }).click();
    await expect(page).toHaveURL(profile);

    expect(await transitions(page)).toHaveLength(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "You" }).click();
    await expect(page).toHaveURL(profile);

    expect(await transitions(page)).toHaveLength(0);
});

test("opening a profile from a row moves the avatar to the header, and going back moves it again", async ({ page }) => {
    await record(page);
    const { username, text } = await posted(page);

    await page.goto("/");
    const row = page.getByRole("article").filter({ hasText: text });
    const avatar = row.locator("a.status__avatar");
    await expect(avatar).toHaveAttribute("href", `/@${username}`);
    await expect(avatar).toHaveAttribute("tabindex", "-1");
    await expect(avatar).toHaveAttribute("aria-hidden", "true");
    await avatar.click();
    await expect(page).toHaveURL(new RegExp(`/@${username}$`));
    await settled(page);

    let seen = await transitions(page);
    expect(seen).toHaveLength(1);
    expect(seen[0].named).toHaveLength(1);
    expect(seen[0].groups).toEqual(expect.arrayContaining(travelled));

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(row).toBeVisible();
    await settled(page);

    seen = await transitions(page);
    expect(seen).toHaveLength(2);
    expect(seen[1].groups).toEqual(expect.arrayContaining(travelled));
});

test("moving between the tabs of a profile starts no transition", async ({ page }) => {
    await record(page);
    const { username } = await posted(page);

    await page.goto(`/@${username}`);
    await page.getByRole("main").getByRole("link", { name: "Posts & replies" }).click();
    await expect(page).toHaveURL(new RegExp(`/@${username}/with_replies$`));
    await expect(page.getByRole("main").locator(".profile-header__name")).toBeVisible();

    expect(await transitions(page)).toEqual([]);
});

test("opening a profile from a follow list row moves the avatar of that row to the header", async ({ page, browser }) => {
    await record(page);
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    const other = await member(browser, "other");
    await followAs(fan.page, fan.token, username);
    await followAs(other.page, other.token, username);
    const key = fan.username.toLowerCase();

    await page.goto(`/@${username}/followers`);
    const main = page.getByRole("main");
    const row = main.getByRole("listitem").filter({ hasText: `@${fan.username}` });
    await expect(main.getByRole("listitem").filter({ hasText: `@${other.username}` }))
        .toBeVisible();
    await row.getByRole("link", { name: fan.username }).click();
    await expect(page).toHaveURL(new RegExp(`/@${fan.username}$`));
    await settled(page);

    const seen = await transitions(page);
    expect(seen).toHaveLength(1);
    expect(seen[0].named).toEqual([`data-avatar:${key}`]);
    expect(seen[0].after).toEqual([`data-avatar-header:${key}`]);
    expect(seen[0].groups).toEqual(expect.arrayContaining(travelled));
});

test("going back from a profile whose header is off screen names no avatar", async ({ page }) => {
    await record(page);
    const username = newUsername("avatar");
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, username);
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    for (let i = 0; i < 12; i++) await post(page, token, `post ${tag} ${i} ${"words ".repeat(60)}`);

    await page.goto("/");
    await page.getByRole("article").first().locator("a.status__avatar").click();
    await expect(page).toHaveURL(new RegExp(`/@${username}$`));
    await settled(page);

    await page.getByRole("article").last().scrollIntoViewIfNeeded();
    await expect(page.locator(".profile-header__avatar")).not.toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await settled(page);

    const seen = await transitions(page);
    expect(seen).toHaveLength(2);
    expect(seen[1].named).toEqual([]);
});
