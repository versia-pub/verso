import type { Browser, Page } from "@playwright/test";
import { expect, logIn, newUsername, tokenOf } from "./fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";

/** Logs in as a new viewer, and gives the access token. */
export const logInLister = async (page: Page): Promise<string> => {
    await logIn(page, newUsername("lister"));

    return await tokenOf(page);
};

/** The id of the account `username`. */
export const accountId = async (page: Page, username: string): Promise<string> => {
    const found = await page.request.get(`/api/v1/accounts/lookup?acct=${username}`);
    expect(found.ok(), await found.text()).toBe(true);
    const { id } = await found.json() as { id: string };

    return id;
};

/** An account that the viewer of `token` follows, so that it may be a member. */
export const followed = async (
    page: Page,
    browser: Browser,
    token: string,
): Promise<{ page: Page; username: string; token: string; id: string }> => {
    const author = await member(browser, "listed");
    await followAs(page, token, author.username);

    return { ...author, id: await accountId(page, author.username) };
};

export const addMember = async (
    page: Page,
    token: string,
    list: string,
    account: string,
): Promise<void> => {
    const added = await page.request.post(`/api/v1/lists/${list}/accounts`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { account_ids: [account] },
    });
    expect(added.ok(), await added.text()).toBe(true);
};

/** Makes a list of the viewer of `token` with `members`, and gives its id. */
export const makeList = async (
    page: Page,
    token: string,
    title: string,
    ...members: readonly string[]
): Promise<string> => {
    const created = await page.request.post("/api/v1/lists", {
        headers: { Authorization: `Bearer ${token}` },
        data: { title },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const { id } = await created.json() as { id: string };
    for (const account of members) await addMember(page, token, id, account);

    return id;
};

/** How far the page scrolls sideways. */
export const sideways = (page: Page): Promise<number> =>
    page.evaluate(() => document.documentElement.scrollWidth - globalThis.innerWidth);
