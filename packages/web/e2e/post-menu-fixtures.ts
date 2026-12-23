/**
 * What the tests of a post's ⋯ menu and its Report dialog share.
 * @module
 */
import type { Locator, Page } from "@playwright/test";
import { remoteAccess } from "../dev/remote.ts";
import { createClient } from "../src/lib/api/mod.ts";
import { expect, newUsername, tokenOf } from "./fixtures.ts";
import { remotePort } from "./ports.ts";

/** The post with `text` on the page. */
export const postWith = (page: Page, text: string): Locator =>
    page.getByRole("article").filter({ hasText: text });

/** The ⋯ button of `post`. */
export const opener = (post: Locator): Locator =>
    post.getByRole("button", { name: /^More for post by / });

/** The open post menu. */
export const postMenu = (page: Page): Locator =>
    page.getByRole("dialog", { name: /^More for post by / });

/** The items of `menu`, in order. */
export const items = (menu: Locator): Locator => menu.locator("[data-menu-item]");

/** The button item of `menu` that says `name`. */
export const item = (menu: Locator, name: string): Locator =>
    menu.getByRole("button", { name, exact: true });

/** Opens the menu of `post` with its button, and returns it. */
export const openMenu = async (post: Locator): Promise<Locator> => {
    await opener(post).click();
    const menu = postMenu(post.page());
    // It takes focus a frame after it shows, which would undo what a test does sooner.
    await expect(items(menu).first()).toBeFocused();

    return menu;
};

/** The toast that says exactly `message`. */
export const toast = (page: Page, message: string): Locator =>
    page.locator(".toasts__item").filter({ visible: true }).getByText(message, { exact: true });

/**
 * Makes an account on the second instance that the signed-in account of `page` follows, and has
 * it post `text`. Returns the post as this instance knows it.
 */
export const remotePost = async (
    page: Page,
    baseURL: string | undefined,
    text: string,
): Promise<{ id: string; acct: string; url: string }> => {
    if (baseURL === undefined) throw new Error("There is no base URL");

    const remote = remoteAccess(remotePort);
    const username = newUsername("far");
    const far = createClient(remote.origin, {
        token: await remote.signIn(username),
        fetch: remote.fetch,
    });
    const near = createClient(baseURL, { token: await tokenOf(page) });

    const account = await near.accounts.lookup(`${username}@remote.test`);
    await near.accounts.follow(account.id);
    await expect.poll(async () => {
        const [relationship] = await near.accounts.relationships([account.id]);

        return relationship.following;
    }, { timeout: 30_000 }).toBe(true);

    // A post reaches only the followers it has when it is made.
    await far.statuses.post({ status: text, visibility: "public" });
    let found: { id: string; url: string | null } | undefined;
    await expect.poll(async () => {
        const statuses = await near.accounts.statuses(account.id);
        found = statuses.items.find((status) => status.content.includes(text));

        return found !== undefined;
    }, { timeout: 30_000 }).toBe(true);
    if (found?.url == null) throw new Error("The remote post has no URL");

    return { id: found.id, acct: account.acct, url: found.url };
};
